import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";

// Todas las migraciones reales sobre un Postgres limpio (sin red ni datos).
const home = "00000000-0000-4000-8000-000000000001",
  user = "00000000-0000-4000-8000-000000000002",
  goal = "00000000-0000-4000-8000-000000000003";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role;
    create schema auth; create schema storage; create schema extensions;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql as $$ select '${user}'::uuid $$;
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
    alter table storage.objects enable row level security;
    create publication supabase_realtime;
    create function storage.foldername(text) returns text[] language sql as $$ select string_to_array($1,'/') $$;
  `);
  for (const f of (await readdir("supabase/migrations")).filter((f) => f.endsWith(".sql")).sort())
    await db.exec(await readFile(`supabase/migrations/${f}`, "utf8"));
  await db.exec(`
    insert into auth.users(id) values ('${user}');
    insert into households(id,name) values ('${home}','Casa');
    insert into profiles(id,household_id,full_name,role) values ('${user}','${home}','Yo','admin');
    insert into savings_goals(id,household_id,created_by,name,type,target_amount)
      values ('${goal}','${home}','${user}','Detergente','provision',30);
  `);
}, 180000);

it("crea una provisión virtual sin tope con su regla o revierte ambos cambios", async () => {
  await db.exec("begin");
  try {
    const fund = JSON.stringify({ name: "Fondo recurrente", target_amount: 10, color: "#10b981", icon: "house", cadence: "quincenal", cycle_start: "2026-12-15" });
    const { rows: [created] } = await db.query<{ id: string }>(
      "select create_scheduled_provision($1,null,'2026-12-15','fixed',10,true,100,'semi_monthly',true) id", [fund],
    );
    expect((await db.query(
      "select frequency, automatic, uncapped, next_date::text from income_provision_rules where goal_id=$1", [created.id],
    )).rows).toEqual([{ frequency: "semi_monthly", automatic: true, uncapped: true, next_date: "2026-12-15" }]);
    expect((await db.query("select target_date, cadence from savings_goals where id=$1", [created.id])).rows)
      .toEqual([{ target_date: null, cadence: "quincenal" }]);
    await db.exec("savepoint invalid_schedule");
    await expect(db.query(
      "select create_scheduled_provision($1,null,'2026-12-15','target',10,true,100,'semi_monthly',false)",
      [JSON.stringify({ ...JSON.parse(fund), name: "Regla inválida" })],
    )).rejects.toThrow("Configura la fecha objetivo");
    await db.exec("rollback to invalid_schedule");
    expect((await db.query("select id from savings_goals where name='Regla inválida'")).rows).toEqual([]);
  } finally {
    await db.exec("rollback");
  }
});

it("adelanta un aporte de calendario una sola vez y mantiene la siguiente fecha", async () => {
  await db.exec("begin");
  try {
    const { rows: [dates] } = await db.query<{ advance: string; slot: string; next: string }>(
      `select (day+3)::text as advance,(day+10)::text as slot,(day+17)::text as next
       from (select (now() at time zone timezone)::date as day from households where id=$1) h`, [home],
    );
    const fund = JSON.stringify({ name: "Fondo con adelanto", target_amount: 100, color: "#10b981", icon: "house" });
    const { rows: [created] } = await db.query<{ id: string }>(
      "select create_scheduled_provision($1,null,$2,'fixed',10,true,100,'weekly',false) as id", [fund, dates.slot],
    );
    const advance = (date: string | null) =>
      db.query("select advance_calendar_provision($1,$2,$3)", [created.id, dates.slot, date]);
    await advance(dates.advance);
    await advance(null);
    await db.query("select prepare_income_provisions($1,$2)", [home, dates.advance]);
    expect((await db.query("select id from income_provision_entries where goal_id=$1", [created.id])).rows).toEqual([]);
    await advance(dates.advance);
    for (const day of [dates.advance, dates.advance, dates.slot])
      await db.query("select prepare_income_provisions($1,$2)", [home, day]);
    expect((await db.query("select next_date::text,next_advance_on from income_provision_rules where goal_id=$1", [created.id])).rows)
      .toEqual([{ next_date: dates.next, next_advance_on: null }]);
    await db.query("select prepare_income_provisions($1,$2)", [home, dates.next]);
    expect((await db.query(
      "select e.scheduled_on::text,t.date::text,t.amount::text from income_provision_entries e join income_provision_movements m on m.entry_id=e.id join transactions t on t.id=m.contribution_id where e.goal_id=$1 order by e.scheduled_on",
      [created.id],
    )).rows).toEqual([
      { scheduled_on: dates.slot, date: dates.advance, amount: "10.00" },
      { scheduled_on: dates.next, date: dates.next, amount: "10.00" },
    ]);
  } finally {
    await db.exec("rollback");
  }
});

const move = (type: string, amount: number) =>
  db.query(
    `insert into transactions(household_id,created_by,type,amount,date,savings_goal_id)
     values ($1,$2,$3,$4,'2026-10-01',$5)`,
    [home, user, type, amount, goal],
  );

it("consolida avisos de tarjeta por corte, aplica la fecha del banco y suprime un corte saldado", async () => {
  await db.exec("begin");
  try {
    const { rows: [card] } = await db.query<{ id: string }>(
      `insert into accounts(household_id,created_by,name,type,credit_limit,statement_closing_day,payment_due_day)
       values ($1,$2,'Tarjeta avisos','credit_card',500,7,25) returning id`, [home, user],
    );
    await db.query(
      `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,staged_at_creation)
       select $1,$2,'expense',25,d,$3,c.id,true from (values ('2026-12-04'::date),('2026-12-05')) as dates(d)
       cross join lateral (select id from categories where household_id=$1 and type='expense' limit 1) c`,
      [home, user, card.id],
    );
    const checkAt = async (today: string) => {
      await db.query("select prepare_card_notifications($1::timestamptz)", [`${today}T15:00:00Z`]);
      return (await db.query<{ condition_key: string }>(
        "select condition_key from user_notifications where finance_card_id=$1 and is_active order by condition_key",
        [card.id],
      )).rows.map((row) => row.condition_key);
    };
    expect(await checkAt("2026-12-07")).toEqual(["cut"]);
    expect(await checkAt("2026-12-18")).toEqual(["due:2026-12-25:7"]);
    expect(await checkAt("2026-12-18")).toEqual(["due:2026-12-25:7"]);
    const tracks = (await db.query<{ id: string }>(
      "select id from card_purchase_tracks where card_id=$1 order by id", [card.id],
    )).rows;
    for (const track of tracks)
      await db.query("select set_staged_purchase_cut($1,'2027-01-07')", [track.id]);
    expect(await checkAt("2026-12-18")).toEqual([]);
    expect(await checkAt("2027-01-07")).toEqual(["cut"]);
    for (const track of tracks)
      await db.query("select set_staged_purchase_cut($1,null)", [track.id]);
    const { rows: [statement] } = await db.query<{ id: string }>(
      "select upsert_card_statement(gen_random_uuid(),$1,'2026-12-07','2026-12-27',50) id", [card.id],
    );
    expect(await checkAt("2026-12-18")).toEqual([]);
    expect(await checkAt("2026-12-25")).toEqual(["due:2026-12-27:2"]);
    await db.query("update reminder_preferences set card_notice_days=array[0] where user_id=$1", [user]);
    await db.query("insert into reminder_preferences(user_id,household_id,card_notice_days) values ($1,$2,array[0]) on conflict do nothing", [user, home]);
    expect(await checkAt("2026-12-25")).toEqual([]);
    expect(await checkAt("2026-12-27")).toEqual(["due:2026-12-27:0"]);
    await db.query("update reminder_preferences set push_enabled=true where user_id=$1", [user]);
    await db.query(
      `insert into push_subscriptions(household_id,user_id,endpoint,keys,device_token_hash)
       values ($1,$2,'https://fcm.googleapis.com/test','{}','fixture-card-notice')`,
      [home, user],
    );
    await checkAt("2026-12-27");
    const { rows: [claims] } = await db.query<{ jobs: { id: string; finance_card_id: string }[] }>(
      "select claim_notification_deliveries(10,'2026-12-27 15:00Z') jobs",
    );
    expect(claims.jobs).toEqual([expect.objectContaining({ finance_card_id: card.id, reminder_id: null })]);
    const { rows: [payment] } = await db.query<{ id: string }>(
      "insert into card_payments(id,household_id,created_by,card_id,date) values (gen_random_uuid(),$1,$2,$3,'2026-12-27') returning id", [home, user, card.id],
    );
    await db.query(
      "insert into card_statement_allocations(household_id,card_payment_id,statement_id,amount) values ($1,$2,$3,50)",
      [home, payment.id, statement.id],
    );
    expect(await checkAt("2026-12-27")).toEqual([]);
    expect((await db.query("select claim_notification_deliveries(10,'2026-12-27 15:05Z') jobs")).rows).toEqual([{ jobs: [] }]);
    expect((await db.query("select status from notification_deliveries where id=$1", [claims.jobs[0].id])).rows).toEqual([{ status: "cancelled" }]);
    expect((await db.query<{ totals: Record<string, number> }>(
      "select staged_purchase_totals() totals",
    )).rows[0].totals[card.id]).toBeUndefined();
  } finally {
    await db.exec("rollback");
  }
});

it("encola avisos de préstamos y pagos, evita duplicados e invalida préstamos cerrados", async () => {
  await db.exec("begin");
  try {
    const { rows: [loan] } = await db.query<{ id: string }>(
      "insert into loans(household_id,created_by,debtor,amount,date,expected_payment_date,direction) values ($1,$2,'Préstamo de prueba',50,'2026-12-10','2026-12-20','borrowed') returning id",
      [home, user],
    );
    await db.query(
      "insert into reminder_preferences(user_id,household_id,push_enabled) values ($1,$2,true) on conflict(user_id) do update set push_enabled=true",
      [user, home],
    );
    await db.query(
      "insert into push_subscriptions(household_id,user_id,endpoint,keys,device_token_hash) values ($1,$2,'https://fcm.googleapis.com/finance-push','{}','finance-push')",
      [home, user],
    );
    await db.query(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Cuenta de prueba','cash')",
      [home, user],
    );
    await db.query(
      `insert into recurring_rules(household_id,created_by,name,type,amount,frequency,start_date,next_run_date,account_id,category_id)
        select $1,$2,'Pago de prueba','expense',12,'monthly','2026-12-20','2026-12-20',a.id,c.id
        from (select id from accounts where household_id=$1 and name='Cuenta de prueba' limit 1) a
        cross join (select id from categories where household_id=$1 and type='expense' limit 1) c`,
      [home, user],
    );
    const prepare = async (day: number) =>
      db.query("select prepare_finance_notifications($1) as queued", [`2026-12-${day} 15:00Z`]);
    expect((await prepare(13)).rows).toEqual([{ queued: 2 }]);
    expect((await prepare(13)).rows).toEqual([{ queued: 0 }]);
    expect((await db.query<{ jobs: { finance_topic: string }[] }>(
      "select claim_notification_deliveries(10,'2026-12-13 15:00Z') jobs",
    )).rows[0].jobs.map((job) => job.finance_topic).sort()).toEqual(["loans", "payments"]);
    expect((await prepare(20)).rows).toEqual([{ queued: 2 }]);
    expect((await prepare(21)).rows).toEqual([{ queued: 1 }]);
    expect((await prepare(22)).rows).toEqual([{ queued: 0 }]);
    await db.query("update loans set status='written_off' where id=$1", [loan.id]);
    await prepare(22);
    expect((await db.query("select id from user_notifications where finance_topic='loans' and is_active")).rows).toEqual([]);
  } finally {
    await db.exec("rollback");
  }
});

it("avisa de un corte normal y usa la fecha de pago confirmada sin compras en seguimiento", async () => {
  await db.exec("begin");
  try {
    const { rows: [card] } = await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day) values ($1,$2,'Tarjeta normal','credit_card',80,500,7,25) returning id",
      [home,user],
    );
    await db.query("select prepare_card_notifications('2026-12-07 15:00Z')");
    expect((await db.query("select condition_key from user_notifications where finance_card_id=$1 and is_active", [card.id])).rows)
      .toEqual([{ condition_key: "cut" }]);
    await db.query("select upsert_card_statement(gen_random_uuid(),$1,'2026-12-07','2026-12-28',80)", [card.id]);
    await db.query("select prepare_card_notifications('2026-12-28 15:00Z')");
    expect((await db.query("select condition_key from user_notifications where finance_card_id=$1 and is_active", [card.id])).rows)
      .toEqual([{ condition_key: "due:2026-12-28:0" }]);
  } finally {
    await db.exec("rollback");
  }
});

it("agrupa los saldos al corte y los pendientes de tarjeta sin cambiar sus valores", async () => {
  await db.exec("begin");
  try {
    await db.query(
      "insert into accounts(household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day) values ($1,$2,'Tarjeta','credit_card',50,500,7,25)",
      [home, user],
    );
    const result = await db.query<{ matches: boolean }>(`
      with cuts as (select jsonb_object_agg(id, '2026-10-07'::text) as dates from accounts),
      batch as (select analytics_account_totals('2026-10-10', dates) as data from cuts)
      select bool_and(
        (batch.data -> a.id::text ->> 'balance')::numeric = account_balance_on(a.id, '2026-10-10')
        and (batch.data -> a.id::text ->> 'future_installments')::numeric = card_unbilled_installments(a.id, '2026-10-10')
        and (batch.data -> a.id::text ->> 'unpaid')::numeric = card_statement_unpaid(a.id, '2026-10-07', '2026-10-10')
      ) as matches from accounts a cross join batch where a.type = 'credit_card'
    `);
    expect(result.rows[0].matches).toBe(true);
  } finally {
    await db.exec("rollback");
  }
});

describe("metas de ahorro", () => {
  it("aparta y libera dinero que ya está en la cuenta vinculada sin mover su saldo", async () => {
    await db.exec("begin");
    const account = "00000000-0000-4000-8000-000000000021";
    const linkedGoal = "00000000-0000-4000-8000-000000000022";
    await db.query("insert into accounts(id,household_id,created_by,name,type,opening_balance) values ($1,$2,$3,'MULTIMONEY','savings',400)", [account, home, user]);
    await db.query("insert into savings_goals(id,household_id,created_by,name,type,target_amount,account_id) values ($1,$2,$3,'Viaje','goal',500,$4)", [linkedGoal, home, user, account]);
    await db.query("select savings_goal_operation($1,'goal_contribution',200,'2026-10-01',$2)", [linkedGoal, account]);
    const balance = await db.query<{ balance: string }>("select balance::text from account_balances() where account_id=$1", [account]);
    expect(Number(balance.rows[0].balance)).toBe(400);
    const reserved = await db.query<{ total: string }>("select sum(amount)::text total from transactions where savings_goal_id=$1", [linkedGoal]);
    expect(Number(reserved.rows[0].total)).toBe(200);
    await db.query("select savings_goal_operation($1,'goal_withdrawal',50,'2026-10-02',$2)", [linkedGoal, account]);
    expect(Number((await db.query<{ balance: string }>("select balance::text from account_balances() where account_id=$1", [account])).rows[0].balance)).toBe(400);
    const other = "00000000-0000-4000-8000-000000000023";
    await db.query("insert into accounts(id,household_id,created_by,name,type,opening_balance) values ($1,$2,$3,'Efectivo','cash',100)", [other, home, user]);
    await db.query("select savings_goal_operation($1,'goal_contribution',25,'2026-10-03',$2)", [linkedGoal, other]);
    const balances = await db.query<{ account_id: string; balance: string }>("select account_id,balance::text from account_balances() where account_id in ($1,$2)", [account, other]);
    expect(Object.fromEntries(balances.rows.map((row) => [row.account_id, Number(row.balance)]))).toEqual({ [account]: 425, [other]: 75 });
    await expect(db.query("select savings_goal_operation($1,'goal_withdrawal',500,'2026-10-04',$2)", [linkedGoal, account])).rejects.toThrow("El retiro supera el dinero apartado");
    await db.exec("rollback");
  });
  it("aporta y retira (regresión: `amount` sin calificar en el guardián)", async () => {
    await move("goal_contribution", 10);
    await move("goal_withdrawal", 4);
    await expect(move("goal_withdrawal", 7)).rejects.toThrow("El retiro supera el dinero apartado");
  });
});

describe("catálogo base y orden", () => {
  it("al crear el admin se siembran los 4 métodos de pago, sin duplicar", async () => {
    const r = await db.query<{ type: string }>(
      "select type::text from payment_methods where household_id=$1 order by type",
      [home],
    );
    expect(r.rows.map((x) => x.type)).toEqual(["cash", "credit", "debit", "transfer"]);
    await db.query("select seed_payment_methods($1,$2)", [home, user]);
    const again = await db.query<{ n: number }>("select count(*)::int n from payment_methods where household_id=$1", [home]);
    expect(again.rows[0].n).toBe(4);
  });
  it("las tarjetas van primero", async () => {
    await db.exec(`
      insert into accounts(household_id,created_by,name,type,opening_balance) values
        ('${home}','${user}','Ahorro','savings',0);
      insert into accounts(household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day)
        values ('${home}','${user}','Visa','credit_card',0,1000,7,25);
    `);
    const r = await db.query<{ name: string }>(
      "select name from accounts where household_id=$1 order by sort_rank, name",
      [home],
    );
    expect(r.rows[0].name).toBe("Visa");
  });
});

describe("personas de préstamos", () => {
  it("agrupa los préstamos en ambas direcciones y permite vincular los anteriores sin crear abonos", async () => {
    await db.exec("begin");
    try {
      const person = (await db.query<{ id: string }>(
        "insert into loan_people(household_id,name) values ($1,'Ana') returning id",
        [home],
      )).rows[0].id;
      const account = (await db.query<{ id: string }>(
        "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Caja','cash',100) returning id",
        [home, user],
      )).rows[0].id;
      await db.query("select loan_create_for_person($1,'lent',25,'2026-10-01',p_account_id => $2)", [person, account]);
      const old = (await db.query<{ id: string }>("select debt_create('Ana anterior',15,'2026-10-01') id")).rows[0].id;
      await db.query("select loan_set_person($1,$2)", [old, person]);
      await db.query("select loan_create_for_person($1,'borrowed',10,'2026-10-01')", [person]);
      const { rows } = await db.query<{ snapshot: { person_id: string; direction: string; pending: number; debtor: string }[] }>(
        "select loan_snapshot('loans') snapshot",
      );
      expect(rows[0].snapshot.filter((loan) => loan.person_id === person)).toEqual(expect.arrayContaining([
        expect.objectContaining({ direction: "lent", pending: 25, debtor: "Ana" }),
        expect.objectContaining({ direction: "borrowed", pending: 15, debtor: "Ana anterior" }),
        expect.objectContaining({ direction: "borrowed", pending: 10, debtor: "Ana" }),
      ]));
      const movements = await db.query<{ count: number }>("select count(*)::int count from transactions where loan_id=$1", [old]);
      expect(movements.rows[0].count).toBe(0);
      const otherHome = (await db.query<{ id: string }>("insert into households(name) values ('Otro hogar') returning id")).rows[0].id;
      const otherPerson = (await db.query<{ id: string }>(
        "insert into loan_people(household_id,name) values ($1,'Persona de otro hogar') returning id",
        [otherHome],
      )).rows[0].id;
      await db.exec("set local role authenticated; savepoint cross_household");
      const people = await db.query<{ id: string }>("select id from loan_people");
      expect(people.rows).toEqual([{ id: person }]);
      const customized = await db.query<{ emoji: string; color: string }>(
        "update loan_people set emoji='🦊', color='#db2777' where id=$1 returning emoji,color",
        [person],
      );
      expect(customized.rows).toEqual([{ emoji: "🦊", color: "#db2777" }]);
      const foreignUpdate = await db.query("update loan_people set color='#16a34a' where id=$1 returning id", [otherPerson]);
      expect(foreignUpdate.rows).toEqual([]);
      await expect(db.query("select loan_set_person($1,$2)", [old, otherPerson])).rejects.toThrow("Persona no disponible");
      await db.exec("rollback to cross_household");
      await db.query("select loan_set_person($1,null)", [old]);
      const unlinked = await db.query<{ snapshot: { id: string; person_id: string | null }[] }>("select loan_snapshot('loans') snapshot");
      expect(unlinked.rows[0].snapshot.find((loan) => loan.id === old)?.person_id).toBeNull();
    } finally {
      await db.exec("rollback");
    }
  });
});

describe("reservas de fondos", () => {
  it("«Ya lo compré» usa lo apartado y reinicia el ciclo con la misma duración", async () => {
    const p = "00000000-0000-4000-8000-000000000010";
    await db.exec(`
      insert into savings_goals(id,household_id,created_by,name,type,target_amount,target_date,cadence,cycle_start)
        values ('${p}','${home}','${user}','Detergente grande','provision',25,'2026-12-01','quincenal','2026-09-01');
      insert into transactions(household_id,created_by,type,amount,date,savings_goal_id)
        values ('${home}','${user}','goal_contribution',20,'2026-09-15','${p}');
      insert into accounts(id,household_id,created_by,name,type,opening_balance)
        values ('00000000-0000-4000-8000-000000000011','${home}','${user}','Billetera','cash',500);
      update accounts set created_at='2026-09-01T00:00:00Z' where id='00000000-0000-4000-8000-000000000011';
    `);
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const tx = (
      await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,description)
         values ($1,$2,'expense',24,'2026-10-10','00000000-0000-4000-8000-000000000011',$3,'Detergente') returning id`,
        [home, user, cat],
      )
    ).rows[0].id;
    await db.query("select provision_restart($1,$2)", [p, tx]);
    const g = (
      await db.query<{ cycle_start: string; target_date: string; last_purchase_transaction_id: string; bal: string }>(
        `select cycle_start::text, target_date::text, last_purchase_transaction_id,
           (select sum(case when type='goal_contribution' then amount else -amount end) from transactions where savings_goal_id=g.id)::text bal
         from savings_goals g where id=$1`,
        [p],
      )
    ).rows[0];
    expect(g).toEqual({ cycle_start: "2026-10-10", target_date: "2027-01-09", last_purchase_transaction_id: tx, bal: "0.00" });
  });
});

describe("deudas que debo", () => {
  const cash = "00000000-0000-4000-8000-000000000011";
  const balance = async () =>
    Number((await db.query<{ b: string }>("select balance::text b from account_balances() where account_id=$1", [cash])).rows[0].b);
  const worth = async () => {
    const r = await db.query<{ s: { netWorth: { balance: number }[] } }>(
      "select analytics_snapshot('2026-10-01','2026-10-31','dashboard') s",
    );
    return Number(r.rows[0].s.netWorth.at(-1)!.balance);
  };

  it("crear no mueve dinero; resta del patrimonio; abonar sale de la cuenta y liquida", async () => {
    const before = { cash: await balance(), worth: await worth() };
    const id = (await db.query<{ id: string }>("select debt_create('Hermano',80,'2026-10-01',null,'Entrada del concierto') id")).rows[0].id;
    expect(await balance()).toBe(before.cash);
    expect(await worth()).toBeCloseTo(before.worth - 80);

    await db.query("select debt_pay($1,30,'2026-10-05',$2)", [id, cash]);
    expect(await balance()).toBeCloseTo(before.cash - 30);
    // Pagar baja la cuenta y la deuda por igual: el patrimonio queda igual que antes del abono.
    expect(await worth()).toBeCloseTo(before.worth - 80);
    let loan = (await db.query<{ recovered_amount: string; status: string }>("select recovered_amount::text, status from loans where id=$1", [id])).rows[0];
    expect(loan).toEqual({ recovered_amount: "30.00", status: "active" });

    await db.query("select debt_pay($1,50,'2026-10-06',$2)", [id, cash]);
    loan = (await db.query<{ recovered_amount: string; status: string }>("select recovered_amount::text, status from loans where id=$1", [id])).rows[0];
    expect(loan).toEqual({ recovered_amount: "80.00", status: "paid" });
    expect(await worth()).toBeCloseTo(before.worth - 80);

    await expect(db.query("select debt_pay($1,1,'2026-10-07',$2)", [id, cash])).rejects.toThrow();
    await expect(db.query("select loan_repay($1,5,'2026-10-07',$2)", [id, cash])).rejects.toThrow("Préstamo no disponible");
    const snap = (await db.query<{ s: { id: string; direction: string; pending: number }[] }>("select loan_snapshot('loans') s")).rows[0].s;
    expect(snap.find((l) => l.id === id)).toMatchObject({ direction: "borrowed", pending: 0 });
  });
});

describe("abonos a una compra de la tarjeta", () => {
  const card = "00000000-0000-4000-8000-000000000021",
    bank = "00000000-0000-4000-8000-000000000022";
  const cardDebt = async () =>
    Number((await db.query<{ b: string }>("select balance::text b from account_balances() where account_id=$1", [card])).rows[0].b);
  const paidOn = async (track: string) =>
    Number((await db.query<{ p: string }>("select coalesce(sum(amount),0)::text p from card_purchase_track_payments where track_id=$1", [track])).rows[0].p);

  it("sigue una compra, le abona con pagos reales a la tarjeta y no deja pasarse", async () => {
    await db.exec(`
      insert into accounts(id,household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day)
        values ('${card}','${home}','${user}','Visa TV','credit_card',0,2000,7,25);
      insert into accounts(id,household_id,created_by,name,type,opening_balance)
        values ('${bank}','${home}','${user}','Ahorro','checking',1000);
    `);
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const tx = (
      await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,description)
         values ($1,$2,'expense',600,'2026-10-01',$3,$4,'Televisor') returning id`,
        [home, user, card, cat],
      )
    ).rows[0].id;
    const track = (await db.query<{ id: string }>("select track_card_purchase($1) id", [tx])).rows[0].id;
    expect((await db.query<{ id: string }>("select track_card_purchase($1) id", [tx])).rows[0].id).toBe(track);
    const debt0 = await cardDebt();

    const p1 = "00000000-0000-4000-8000-000000000031";
    await db.query("select pay_tracked_purchase($1,$2,'2026-10-02',$3,200)", [p1, track, bank]);
    await db.query("select pay_tracked_purchase($1,$2,'2026-10-02',$3,200)", [p1, track, bank]); // doble toque
    await db.query("select pay_tracked_purchase($1,$2,'2026-10-03',$3,300)", ["00000000-0000-4000-8000-000000000032", track, bank]);
    expect(await paidOn(track)).toBe(500);
    expect(await cardDebt()).toBeCloseTo(debt0 - 500);
    await expect(
      db.query("select pay_tracked_purchase($1,$2,'2026-10-04',$3,150)", ["00000000-0000-4000-8000-000000000033", track, bank]),
    ).rejects.toThrow("El abono supera lo que falta de esta compra");

    await db.query("select untrack_card_purchase($1)", [track]);
    const left = await db.query<{ n: number }>("select count(*)::int n from card_payments where id in ($1,'00000000-0000-4000-8000-000000000032')", [p1]);
    expect(left.rows[0].n).toBe(2);
    expect(await cardDebt()).toBeCloseTo(debt0 - 500);
  });

  it("solo se pueden seguir gastos hechos con tarjeta", async () => {
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const tx = (
      await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,description)
         values ($1,$2,'expense',10,'2026-10-01',$3,$4,'Café') returning id`,
        [home, user, bank, cat],
      )
    ).rows[0].id;
    await expect(db.query("select track_card_purchase($1)", [tx])).rejects.toThrow("Elige un gasto hecho con esta tarjeta");
  });
});

describe("préstamos de compras", () => {
  it("crea un préstamo con compras por importe e ítems y revierte cuando se supera lo disponible", async () => {
    await db.exec("begin");
    try {
      const { rows: [{ id: person }] } = await db.query<{ id: string }>(
        "insert into loan_people(household_id,name) values ($1,'Compra sin ítems') returning id", [home],
      );
      const { rows: [{ id: account }] } = await db.query<{ id: string }>(
        "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Caja mixta','cash') returning id", [home,user],
      );
      const item = "00000000-0000-4000-8000-000000000031";
      const { rows: [plain, itemized] } = await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,purchase_items,category_id)
         select $1,$2,'expense',v.amount,'2026-12-15',$3,v.items,c.id from (values (30,'[]'::jsonb),(20,$4::jsonb)) v(amount,items)
         cross join lateral (select id from categories where household_id=$1 and type='expense' limit 1) c returning id`,
        [home,user,account,JSON.stringify([{ id:item,name:"Pasta",quantity:4,unitCents:500 }])],
      );
      const create = (amount: number, withItems = false) => db.query<{ id: string }>(
        "select loan_create_with_purchase_references($1,'2026-12-16',null,null,$2,$3) id",
        [person, JSON.stringify(withItems ? [{ purchase_id:itemized.id,item_id:item,quantity:2 }] : []),
          JSON.stringify([{ purchase_id:plain.id,amount }])],
      );
      const { rows: [{ id: loan }] } = await create(12.5, true);
      expect((await db.query("select amount::text,account_id from transactions where loan_id=$1 and type='loan_out'", [loan])).rows)
        .toEqual([{ amount: "22.50", account_id: null }]);
      expect((await db.query("select amount::text from loan_purchase_references where loan_id=$1 order by amount", [loan])).rows)
        .toEqual([{ amount: "10.00" }, { amount: "12.50" }]);
      expect((await db.query("select jsonb_array_length(loan_reference_items($1)) as items", [loan])).rows).toEqual([{ items: 1 }]);
      await db.exec("savepoint overassigned");
      await expect(create(18)).rejects.toThrow("El total vinculado supera el importe de la compra");
      await db.exec("rollback to overassigned");
      await create(17.5);
      expect((await db.query("select count(*)::int as loans from loans where person_id=$1", [person])).rows).toEqual([{ loans: 2 }]);
    } finally {
      await db.exec("rollback");
    }
  });

  it("comparte unidades entre personas y concilia abonos parciales sin duplicar la compra", async () => {
    await db.exec("begin");
    try {
      const [ana, leo] = (
        await db.query<{ id: string }>(
          "insert into loan_people(household_id,name) values ($1,'Ana compras'),($1,'Leo compras') returning id",
          [home],
        )
      ).rows.map((row) => row.id);
      const account = (
        await db.query<{ id: string }>(
          "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Caja compras','cash',100) returning id",
          [home, user],
        )
      ).rows[0].id;
      const item = "00000000-0000-4000-8000-000000000031";
      const second = "00000000-0000-4000-8000-000000000032";
      const category = (
        await db.query<{ id: string }>(
          "select id from categories where household_id=$1 and type='expense' limit 1",
          [home],
        )
      ).rows[0].id;
      const purchases = (
        await db.query<{ id: string }>(
          "insert into transactions(household_id,created_by,type,amount,date,account_id,purchase_items,category_id) values ($1,$2,'expense',20,'2026-11-01',$3,$4,$6),($1,$2,'expense',3,'2026-11-01',$3,$5,$6) returning id",
          [
            home,
            user,
            account,
            JSON.stringify([
              { id: item, name: "Pasta", quantity: 4, unitCents: 500 },
            ]),
            JSON.stringify([
              { id: second, name: "Salsa", quantity: 1, unitCents: 300 },
            ]),
            category,
          ],
        )
      ).rows;
      const create = (person: string, quantity: number, both = false) =>
        db.query<{ id: string }>(
          "select loan_create_from_purchases($1,'2026-11-01',null,null,$2) id",
          [
            person,
            JSON.stringify([
              { purchase_id: purchases[0].id, item_id: item, quantity },
              ...(both
                ? [
                    {
                      purchase_id: purchases[1].id,
                      item_id: second,
                      quantity: 1,
                    },
                  ]
                : []),
            ]),
          ],
        );
      const loan = (await create(ana, 2, true)).rows[0].id;
      const { rows } = await db.query<{ itemized: boolean }>(
        "select (row->>'has_purchase_items')::boolean itemized from jsonb_array_elements(loan_snapshot('loans')) row where row->>'id'=$1",
        [loan],
      );
      expect(rows).toEqual([{ itemized: true }]);
      await create(leo, 2);
      await db.exec("savepoint overassign");
      await expect(create(leo, 1)).rejects.toThrow(
        "supera las unidades disponibles",
      );
      await db.exec("rollback to overassign");

      const allocations = (
        await db.query<{ id: string; name: string }>(
          "select id,name from loan_purchase_items where loan_id=$1 order by name",
          [loan],
        )
      ).rows;
      const partial = (
        await db.query<{ id: string }>(
          "select loan_repay_items($1,'2026-11-02',$2,$3) id",
          [
            loan,
            account,
            JSON.stringify([
              { loan_item_id: allocations[0].id, amount_cents: 250 },
              { loan_item_id: allocations[1].id, amount_cents: 300 },
            ]),
          ],
        )
      ).rows[0].id;
      const state = () =>
        db.query<{ amount: string; recovered: string; balance: string }>(
          "select amount::text, recovered_amount::text recovered, (select balance::text from account_balances() where account_id=$2) balance from loans where id=$1",
          [loan, account],
        );
      expect((await state()).rows[0]).toEqual({
        amount: "13.00",
        recovered: "5.50",
        balance: "82.50",
      });
      await db.exec("savepoint overpay");
      await expect(
        db.query("select loan_repay_items($1,'2026-11-02',$2,$3)", [
          loan,
          account,
          JSON.stringify([
            { loan_item_id: allocations[0].id, amount_cents: 751 },
          ]),
        ]),
      ).rejects.toThrow("supera lo pendiente");
      await db.exec("rollback to overpay");
      await db.query("delete from transactions where id=$1", [partial]);
      expect((await state()).rows[0]).toEqual({
        amount: "13.00",
        recovered: "0.00",
        balance: "77.00",
      });
      expect(
        (
          await db.query(
            "select 1 from loan_item_repayments where transaction_id=$1",
            [partial],
          )
        ).rows,
      ).toHaveLength(0);
      await db.query("select loan_repay_items($1,'2026-11-02',$2,$3)", [
        loan,
        account,
        JSON.stringify([{ loan_item_id: allocations[0].id, amount_cents: 250 }]),
      ]);
      await db.query("select loan_delete($1)", [loan]);
      expect((await state()).rows).toHaveLength(0);
      expect((await db.query("select id from transactions where loan_id=$1", [loan])).rows).toHaveLength(0);
      const afterDelete = (await db.query<{ balance: string }>(
        "select balance::text from account_balances() where account_id=$1", [account],
      )).rows[0];
      expect(afterDelete.balance).toBe("77.00");
      expect((await create(ana, 2, true)).rows[0].id).toBeTruthy();
    } finally {
      await db.exec("rollback");
    }
  });
});
it("copia los renglones comprados de una lista al movimiento del ticket", async () => {
  await db.exec("begin");
  try {
    const category = (await db.query<{ id: string }>(
      "select id from categories where household_id=$1 and type='expense' limit 1", [home],
    )).rows[0].id;
    const account = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Caja lista','cash') returning id",
      [home, user],
    )).rows[0].id;
    const list = (await db.query<{ id: string }>(
      "insert into shopping_lists(household_id,created_by,name) values ($1,$2,'Compra compartida') returning id",
      [home, user],
    )).rows[0].id;
    const item = (await db.query<{ id: string }>(
      "insert into shopping_list_items(household_id,created_by,list_id,name,quantity,real_price,checked) values ($1,$2,$3,'Café',2,3.25,true) returning id",
      [home, user, list],
    )).rows[0].id;
    const receipt = (await db.query<{ result: { transaction_id: string } }>(
      "select record_shopping_purchase($1,null,array[$2::uuid],$3,$4,'2026-11-01',null,gen_random_uuid()) result",
      [list, item, account, category],
    )).rows[0].result;
    const stored = await db.query<{ purchase_items: unknown }>(
      "select purchase_items from transactions where id=$1", [receipt.transaction_id],
    );
    expect(stored.rows[0].purchase_items).toEqual([{ id: item, name: "Café", quantity: 2, unitCents: 325 }]);
  } finally {
    await db.exec("rollback");
  }
});

describe("fracciones de ítems en préstamos", () => {
  it("asigna 0.5 de un ítem, redondea al centavo y no deja pasar de lo disponible", async () => {
    const person = "00000000-0000-4000-8000-000000000041",
      item = "00000000-0000-4000-8000-000000000042";
    await db.exec(`insert into loan_people(id,household_id,name) values ('${person}','${home}','Hermano')`);
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const purchase = (
      await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,description,purchase_items)
         values ($1,$2,'expense',12.99,'2026-10-05','00000000-0000-4000-8000-000000000022',$3,'Comida del perro',$4::jsonb) returning id`,
        [home, user, cat, JSON.stringify([{ id: item, name: "Comida del perro", quantity: 1, unitCents: 1299 }])],
      )
    ).rows[0].id;
    const half = JSON.stringify([{ purchase_id: purchase, item_id: item, quantity: 0.5 }]);
    const loan = (
      await db.query<{ id: string }>("select loan_create_from_purchases($1,'2026-10-05',null,null,$2::jsonb) id", [person, half])
    ).rows[0].id;
    const row = (await db.query<{ amount: string; q: string }>(
      "select l.amount::text amount, i.quantity::text q from loans l join loan_purchase_items i on i.loan_id=l.id where l.id=$1",
      [loan],
    )).rows[0];
    expect(row).toEqual({ amount: "6.50", q: "0.500" });

    // La otra mitad todavía está disponible; más de eso no.
    await db.query("select loan_create_from_purchases($1,'2026-10-05',null,null,$2::jsonb)", [person, half]);
    await expect(
      db.query("select loan_create_from_purchases($1,'2026-10-05',null,null,$2::jsonb)", [
        person,
        JSON.stringify([{ purchase_id: purchase, item_id: item, quantity: 0.1 }]),
      ]),
    ).rejects.toThrow("La cantidad supera las unidades disponibles");
  });
});

describe("gastos cargados a una meta", () => {
  const trip = "00000000-0000-4000-8000-000000000051";
  const balance = async () =>
    Number((await db.query<{ b: string }>(
      "select coalesce(sum(case when type='goal_contribution' then amount else -amount end),0)::text b from transactions where savings_goal_id=$1 and status='posted'",
      [trip],
    )).rows[0].b);
  const expense = async (amount: number, description: string) => {
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    return (
      await db.query<{ id: string }>(
        `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,description)
         values ($1,$2,'expense',$3,'2026-11-20','00000000-0000-4000-8000-000000000022',$4,$5) returning id`,
        [home, user, amount, cat, description],
      )
    ).rows[0].id;
  };

  it("cargar un gasto baja lo apartado sin mover cuentas; quitarlo o borrar el gasto lo devuelve", async () => {
    await db.exec(`
      insert into savings_goals(id,household_id,created_by,name,type,target_amount)
        values ('${trip}','${home}','${user}','Viaje a Guatemala','goal',1000);
      insert into transactions(household_id,created_by,type,amount,date,savings_goal_id)
        values ('${home}','${user}','goal_contribution',300,'2026-11-01','${trip}');
    `);
    const maleta = await expense(120, "Maleta");
    const link = (await db.query<{ id: string }>("select redeem_goal_expense($1,$2) id", [trip, maleta])).rows[0].id;
    expect(await balance()).toBe(180);
    const w = (await db.query<{ account_id: string | null; destination_account_id: string | null; description: string }>(
      "select t.account_id, t.destination_account_id, t.description from savings_goal_expenses e join transactions t on t.id=e.withdrawal_transaction_id where e.id=$1",
      [link],
    )).rows[0];
    expect(w).toEqual({ account_id: null, destination_account_id: null, description: "Gasto cargado: Maleta" });

    await expect(db.query("select redeem_goal_expense($1,$2)", [trip, maleta])).rejects.toThrow("ya está cargado");
    await db.query("select unredeem_goal_expense($1)", [link]);
    expect(await balance()).toBe(300);

    // Borrar el gasto cargado también deshace el retiro.
    await db.query("select redeem_goal_expense($1,$2)", [trip, maleta]);
    expect(await balance()).toBe(180);
    const project = (await db.query<{ id: string }>(
      "insert into projects(household_id,created_by,name,budget) values ($1,$2,'Viaje vinculado',1000) returning id",
      [home, user],
    )).rows[0].id;
    await db.query("insert into project_savings_goals values ($1,$2,$3)", [project, trip, home]);
    await db.query("select assign_goal_expenses_to_project($1,array[$2::uuid])", [project, maleta]);
    await db.query("select assign_goal_expenses_to_project($1,array[$2::uuid])", [project, maleta]);
    expect((await db.query("select id, amount::text from transactions where project_id=$1", [project])).rows)
      .toEqual([{ id: maleta, amount: "120.00" }]);
    expect(await balance()).toBe(180);
    await db.query("delete from project_savings_goals where project_id=$1", [project]);
    expect((await db.query("select id from transactions where project_id=$1", [project])).rows).toEqual([{ id: maleta }]);
    await db.query("delete from transactions where id=$1", [maleta]);
    expect(await balance()).toBe(300);
    const left = await db.query<{ n: number }>("select count(*)::int n from savings_goal_expenses where goal_id=$1", [trip]);
    expect(left.rows[0].n).toBe(0);
  });

  it("no deja cargar más de lo apartado; permite cargar solo una parte", async () => {
    const tv = await expense(500, "Cámara");
    await expect(db.query("select redeem_goal_expense($1,$2)", [trip, tv])).rejects.toThrow("La meta solo tiene");
    await db.query("select redeem_goal_expense($1,$2,250)", [trip, tv]);
    expect(await balance()).toBe(50);
    // El resumen separa lo gastado: el avance (aportado) sigue en 300.
    const snap = (await db.query<{ s: { id: string; balance: number; spent: number }[] }>("select savings_snapshot('savings') s")).rows[0].s;
    expect(snap.find((g) => g.id === trip)).toMatchObject({ balance: 50, spent: 250 });
  });
});
it("conserva la ocurrencia al confirmar con otra fecha y mantiene el calendario quincenal en SQL", async () => {
  const days = await db.query<{ normal: string; leap: string; january: string }>(`
    select next_occurrence_date('2027-02-14','2027-01-14','early_payday',1)::text normal,
      next_occurrence_date('2028-02-14','2028-01-14','early_payday',1)::text leap,
      next_occurrence_date('2027-12-30','2027-01-14','early_payday',1)::text january
  `);
  expect(days.rows[0]).toEqual({ normal: "2027-02-27", leap: "2028-02-28", january: "2028-01-14" });
  await db.exec("begin");
  try {
    const account = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Cuenta quincena','checking') returning id",
      [home, user],
    )).rows[0].id;
    const category = (await db.query<{ id: string }>(
      "select id from categories where household_id=$1 and type='income' limit 1", [home],
    )).rows[0].id;
    const rule = (await db.query<{ id: string }>(
      `insert into recurring_rules(household_id,created_by,name,type,amount,account_id,category_id,frequency,start_date,next_run_date,mode)
       values ($1,$2,'Quincena','income',100,$3,$4,'early_payday','2027-02-14','2027-02-14','confirm') returning id`,
      [home, user, account, category],
    )).rows[0].id;
    const insert = () => db.query<{ id: string }>(
      `insert into transactions(household_id,created_by,type,amount,account_id,category_id,recurring_rule_id,date,status)
       values ($1,$2,'income',100,$3,$4,$5,'2027-02-14','pending') returning id`,
      [home, user, account, category, rule],
    );
    const movement = (await insert()).rows[0].id;
    const updated = await db.query<{ recurring_on: string }>(
      "update transactions set date='2027-02-16',status='posted',amount=105 where id=$1 returning recurring_on::text", [movement],
    );
    expect(updated.rows[0].recurring_on).toBe("2027-02-14");
    await expect(insert()).rejects.toMatchObject({ code: "23505" });
  } finally {
    await db.exec("rollback");
  }
});

it("compara categorías del período usando solo gastos e ingresos publicados del hogar", async () => {
  await db.exec("begin");
  try {
    const account = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Prueba reporte','checking') returning id",
      [home, user],
    )).rows[0].id;
    const categories = (await db.query<{ id: string; type: string }>(
      "select distinct on (type) id,type from categories where household_id=$1 order by type,id", [home],
    )).rows;
    const income = categories.find((category) => category.type === "income")!.id;
    const expense = categories.find((category) => category.type === "expense")!.id;
    const rule = (await db.query<{ id: string }>(
      `insert into recurring_rules(household_id,created_by,name,type,amount,account_id,category_id,frequency,start_date,next_run_date,mode)
       values ($1,$2,'Previsto','expense',50,$3,$4,'monthly','2027-03-05','2027-04-05','confirm') returning id`,
      [home, user, account, expense],
    )).rows[0].id;
    await db.query(
      `insert into transactions(household_id,created_by,type,amount,account_id,category_id,date,status,recurring_rule_id)
       values ($1,$2,'expense',25.25,$3,$4,'2027-03-02','posted',null),
              ($1,$2,'expense',50,$3,$4,'2027-03-05','pending',$6),
              ($1,$2,'income',120,$3,$5,'2027-03-05','posted',null),
              ($1,$2,'expense',150,$3,$4,'2027-04-01','posted',null)`,
      [home, user, account, expense, income, rule],
    );
    const report = (await db.query<{ value: unknown }>(
      "select report_period_comparison('2027-03-01','2027-03-31') value",
    )).rows[0].value;
    expect(report).toMatchObject({
      income: 120, expense: 25.25, categories: [{ id: expense, amount: 25.25 }],
    });
  } finally {
    await db.exec("rollback");
  }
});

it("vincula una compra a un préstamo existente sin cambiar sus abonos ni el saldo", async () => {
  await db.exec("begin");
  try {
    const account = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Compra vinculada','cash',100) returning id",
      [home, user],
    )).rows[0].id;
    const category = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const expense = (await db.query<{ id: string }>(
      "insert into transactions(household_id,created_by,type,amount,date,account_id,category_id) values ($1,$2,'expense',50,'2026-12-09',$3,$4) returning id",
      [home, user, account, category],
    )).rows[0].id;
    const loan = (await db.query<{ id: string }>(
      "select loan_create_with_balance_effect('Amor',25,'2026-12-09',null,null,$1,true) id", [account],
    )).rows[0].id;
    await db.query("select loan_repay($1,5,'2026-12-09',$2)", [loan, account]);
    await db.query("select save_loan_purchase_reference($1,$2,25,'2027-01-07')", [loan, expense]);
    await db.query("select save_loan_purchase_reference($1,$2,20,'2027-01-07')", [loan, expense]);
    expect((await db.query("select amount::text,closes_on::text from loan_purchase_references where loan_id=$1", [loan])).rows)
      .toEqual([{ amount: "20.00", closes_on: "2027-01-07" }]);
    expect((await db.query("select amount::text,recovered_amount::text from loans where id=$1", [loan])).rows)
      .toEqual([{ amount: "25.00", recovered_amount: "5.00" }]);
    expect((await db.query("select balance::text from account_balances() where account_id=$1", [account])).rows)
      .toEqual([{ balance: "55.00" }]);
    await db.query("select save_loan_purchase_reference($1,$2,null)", [loan, expense]);
    expect((await db.query("select 1 from transactions where id=$1", [expense])).rows).toHaveLength(1);
  } finally {
    await db.exec("rollback");
  }
});

it("mantiene el gasto staged original y concilia el abono programado y un pago anterior sin duplicarlos", async () => {
  await db.exec("begin");
  try {
    const [card, cash] = (await db.query<{ id: string }>(
      `insert into accounts(household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day)
       values ($1,$2,'Visa staged','credit_card',0,1000,7,25),($1,$2,'Efectivo staged','cash',100,null,null,null) returning id`,
      [home, user],
    )).rows.map((row) => row.id);
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    await db.query(
      `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,staged_at_creation)
       values ($1,$2,'expense',50,'2026-12-01',$3,$4,true)`,
      [home, user, card, cat],
    );
    const track = (await db.query<{ id: string }>("select id from card_purchase_tracks where card_id=$1 and staged", [card])).rows[0].id;
    const staged = async (today = "2026-12-05") => (await db.query<{ totals: Record<string, number> }>("select staged_purchase_totals_on($1) totals", [today])).rows[0].totals[card] ?? 0;
    expect(await staged()).toBe(50);
    const id = "00000000-0000-4000-8000-000000000081";
    const second = "00000000-0000-4000-8000-000000000083";
    await db.exec("savepoint legacy_automatic_schedule");
    const { rows: [destination] } = await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Multimoney','savings') returning id",
      [home, user],
    );
    await db.query("select save_staged_purchase_schedule_automatic($1,$2,$3,$4)", [
      track, cash, JSON.stringify([{ id, date: "2026-12-04", amount: 20 }]), destination.id,
    ]);
    expect((await db.query("select process_automatic_staged_payments($1,'2026-12-04') created", [home])).rows)
      .toEqual([{ created: 0 }]);
    expect(await staged("2026-12-03")).toBe(50);
    expect(await staged("2026-12-04")).toBe(30);
    expect((await db.query("select plan_id, amount::text from staged_patrimony_movements('2026-12-04','2026-12-04',$1)", [card])).rows)
      .toEqual([{ plan_id: id, amount: "20.00" }]);
    expect((await db.query("select account_id, balance::text from account_balances() where account_id in ($1,$2,$3)", [cash, card, destination.id])).rows)
      .toEqual(expect.arrayContaining([
        { account_id: cash, balance: "100.00" },
        { account_id: card, balance: "50.00" },
        { account_id: destination.id, balance: "0.00" },
      ]));
    expect((await db.query("select id from transactions where account_id=$1 and type='transfer'", [cash])).rows)
      .toEqual([]);
    await db.exec("rollback to savepoint legacy_automatic_schedule");
    await db.exec("savepoint oversized_schedule");
    await expect(db.query("select save_staged_purchase_schedule($1,$2,$3)", [
      track, cash, JSON.stringify([
        { id, date: "2026-12-04", amount: 20 },
        { id: second, date: "2026-12-25", amount: 31 },
      ]),
    ])).rejects.toThrow("supera el saldo pendiente");
    await db.exec("rollback to savepoint oversized_schedule");
    expect((await db.query("select id from staged_purchase_plans where track_id=$1", [track])).rows).toEqual([]);
    await db.exec("savepoint late_schedule");
    await expect(db.query("select save_staged_purchase_plan($1,$2,$3,'2026-12-26',30)", [second, track, cash]))
      .rejects.toThrow("dentro de la fecha de pago");
    await db.exec("rollback to savepoint late_schedule");
    await db.query("select save_staged_purchase_schedule($1,$2,$3)", [
      track, cash, JSON.stringify([
        { id, date: "2026-12-04", amount: 20 },
        { id: second, date: "2026-12-25", amount: 30 },
      ]),
    ]);
    expect(await staged()).toBe(50);
    await db.exec("savepoint edit_legacy_schedule");
    await db.query("select save_staged_purchase_schedule_with_mode($1,$2,$3,true)", [
      track, cash, JSON.stringify([{ id, date: "2026-12-05", amount: 18 }]),
    ]);
    expect(await staged("2026-12-04")).toBe(50);
    expect(await staged("2026-12-05")).toBe(32);
    await db.query("select save_staged_purchase_plan($1,$2,null,null,null)", [id, track]);
    expect(await staged("2026-12-05")).toBe(50);
    await db.exec("rollback to savepoint edit_legacy_schedule");
    await db.query("select save_staged_purchase_schedule_with_mode($1,$2,$3,true)", [
      track, cash, JSON.stringify([{ id, date: "2026-12-04", amount: 20 }]),
    ]);
    expect(await staged("2026-12-03")).toBe(50);
    expect(await staged("2026-12-04")).toBe(30);
    expect((await db.query("select balance::text from account_balances() where account_id=$1", [cash])).rows)
      .toEqual([{ balance: "100.00" }]);
    await db.query("select confirm_staged_purchase_plan($1,'2026-12-04')", [id]);
    await db.query("select confirm_staged_purchase_plan($1,'2026-12-04')", [id]);
    expect(await staged()).toBe(30);
    expect(await staged("2026-12-24")).toBe(30);
    expect(await staged("2026-12-25")).toBe(0);
    await db.exec("savepoint bank_due_date");
    await db.query(
      "select upsert_card_statement(gen_random_uuid(),$1,'2026-12-07','2026-12-28',50)",
      [card],
    );
    expect(await staged("2026-12-25")).toBe(30);
    expect(await staged("2026-12-28")).toBe(0);
    await db.exec("rollback to savepoint bank_due_date");
    expect((await db.query<{ rows: unknown[] }>("select project_staged_purchase_plans() rows")).rows[0].rows).toHaveLength(1);
    const payment = "00000000-0000-4000-8000-000000000082";
    await db.query("select pay_credit_card_and_settle($1,$2,'2026-12-05',$3)", [payment,card,JSON.stringify([{account_id:cash,amount:30}])]);
    await db.query("select assign_existing_card_payment_to_purchase($1,$2,30)", [track,payment]);
    await db.query("select assign_existing_card_payment_to_purchase($1,$2,30)", [track,payment]);
    expect(await staged()).toBe(0);
    expect((await db.query("select balance::text from account_balances() where account_id=$1", [cash])).rows)
      .toEqual([{ balance: "50.00" }]);
  } finally {
    await db.exec("rollback");
  }
});

it("mueve la primera cuota y conserva el gasto y el pago de contado del corte anterior", async () => {
  await db.exec("begin");
  try {
    const [card, cash] = (await db.query<{ id: string }>(
      `insert into accounts(household_id,created_by,name,type,opening_balance,credit_limit,statement_closing_day,payment_due_day)
       values ($1,$2,'Visa TV','credit_card',0,1000,16,7),($1,$2,'Efectivo TV','cash',100,null,null,null) returning id`,
      [home, user],
    )).rows.map((row) => row.id);
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='expense' limit 1", [home])).rows[0].id;
    const plan = "00000000-0000-4000-8000-000000000086";
    const payment = "00000000-0000-4000-8000-000000000087";
    await db.query("select create_card_installment_with_progress($1,$2,'TV',255,18,0,'original','2026-11-14','2026-11-16',false,$3)", [plan, card, cat]);
    await db.query("select save_card_statement_with_installments(gen_random_uuid(),$1,'2026-11-16','2026-12-07',3.50,'')", [card]);
    await db.query("select pay_credit_card_and_settle($1,$2,'2026-11-30',$3)", [payment,card,JSON.stringify([{account_id:cash,amount:3.5}])]);
    expect((await db.query("select amount::text from card_installment_payment_allocations where card_payment_id=$1", [payment])).rows).toEqual([{ amount: "3.50" }]);
    await db.query("select correct_installment_first_cut($1,'2026-12-16')", [plan]);
    await db.query("select correct_installment_first_cut($1,'2026-12-16')", [plan]);
    expect((await db.query("select amount::text from card_installment_payment_allocations where card_payment_id=$1", [payment])).rows).toEqual([]);
    expect((await db.query("select amount::text from card_statement_allocations where card_payment_id=$1", [payment])).rows).toEqual([{ amount: "3.50" }]);
    expect((await db.query("select amount::text,date::text from transactions where account_id=$1 and type='expense'", [card])).rows).toEqual([{ amount: "255.00", date: "2026-11-14" }]);
    expect((await db.query("select installment,close_date::text,round(amount,2)::text as amount from card_installment_schedule($1,'2026-11-15','2026-12-16') where plan_id=$2", [card, plan])).rows)
      .toEqual([{ installment: 1, close_date: "2026-12-16", amount: "14.16" }]);
    expect((await db.query(
      "select purchase_id is not null as linked, installment, booked_on::text, round(amount,2)::text as amount from installment_patrimony_movements('2026-11-16','2026-12-16',$1)",
      [card],
    )).rows).toEqual([{ linked: true, installment: 1, booked_on: "2026-12-16", amount: "10.66" }]);
  } finally { await db.exec("rollback"); }
});

it("solo aparta de ingresos publicados y respeta el saldo libre y los reintentos", async () => {
  await db.exec("begin");
  try {
    const bank = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Banco provisión','checking',0) returning id",
      [home,user],
    )).rows[0].id;
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='income' limit 1", [home])).rows[0].id;
    const income = (await db.query<{ id: string }>(
      `insert into recurring_rules(household_id,created_by,name,type,amount,account_id,category_id,frequency,start_date,next_run_date,mode)
       values ($1,$2,'Quincena provisión','income',100,$3,$4,'early_payday','2026-12-14','2026-12-30','confirm') returning id`, [home,user,bank,cat],
    )).rows[0].id;
    const [first, second] = (await db.query<{ id: string }>(
      `insert into savings_goals(household_id,created_by,name,type,target_amount,account_id)
       values ($1,$2,'Súper','provision',100,$3),($1,$2,'Mantenimiento','provision',100,$3) returning id`, [home,user,bank],
    )).rows.map((row) => row.id);
    await db.query("select configure_income_provision($1,$2,'2026-12-01','percent',75,true,1)", [first,income]);
    await db.query("select configure_income_provision($1,$2,'2026-12-01','fixed',50,true,2)", [second,income]);
    const transaction = (await db.query<{ id: string }>(
      `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,recurring_rule_id,status)
       values ($1,$2,'income',100,'2026-12-14',$3,$4,$5,'pending') returning id`, [home,user,bank,cat,income],
    )).rows[0].id;
    const run = () => db.query("select prepare_income_provisions($1,'2026-12-14')", [home]);
    await run();
    expect((await db.query("select id from income_provision_entries where income_id=$1", [transaction])).rows).toHaveLength(0);
    await db.query("update transactions set status='posted' where id=$1", [transaction]);
    await run();
    await run();
    const entries = (await db.query("select goal_id,requested::text,applied::text from income_provision_entries where income_id=$1", [transaction])).rows;
    expect(entries).toEqual(expect.arrayContaining([
      { goal_id:first,requested:"75.00",applied:"75.00" }, { goal_id:second,requested:"50.00",applied:"25.00" },
    ]));
    expect(entries).toHaveLength(2);
    expect((await db.query("select balance::text from account_balances() where account_id=$1", [bank])).rows).toEqual([{ balance:"100.00" }]);
    const pending = (await db.query<{ id: string }>(
      "select id from income_provision_entries where goal_id=$1 and income_id=$2", [second, transaction],
    )).rows[0].id;
    expect((await db.query("select apply_income_provision_internal($1,$2,'2026-12-14')::text amount", [pending, home])).rows).toEqual([{ amount: "0" }]);
    await db.query("update accounts set opening_balance=25 where id=$1", [bank]);
    expect((await db.query("select apply_income_provision_internal($1,$2,'2026-12-14')::text amount", [pending, home])).rows).toEqual([{ amount: "25.00" }]);
    expect((await db.query("select applied::text from income_provision_entries where id=$1", [pending])).rows).toEqual([{ applied: "50.00" }]);
    await db.query("delete from transactions where id=$1", [transaction]);
    expect((await db.query("select id from transactions where savings_goal_id in ($1,$2)", [first, second])).rows).toHaveLength(0);
  } finally { await db.exec("rollback"); }
});

it("reprograma, omite y vincula ocurrencias sin cambiar el ancla ni duplicar movimientos", async () => {
  await db.exec("begin");
  try {
    const cash = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Cuenta recurrencias','cash') returning id",
      [home,user],
    )).rows[0].id;
    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='income' limit 1",[home])).rows[0].id;
    const rule = (await db.query<{ id: string }>(
      `insert into recurring_rules(household_id,created_by,name,type,amount,account_id,category_id,frequency,start_date,next_run_date,mode)
       values($1,$2,'Quincena','income',100,$3,$4,'early_payday','2026-12-14','2026-12-14','confirm') returning id`,
      [home,user,cash,cat],
    )).rows[0].id;
    await db.query("select set_next_recurring_override($1,'2026-12-14','reschedule','2026-12-13',110,null)",[rule]);
    const run = (date: string) => db.query<{ count: number }>("select process_household_recurring($1,$2) count",[home,date]);
    expect((await run("2026-12-13")).rows[0].count).toBe(1);
    expect((await run("2026-12-14")).rows[0].count).toBe(0);
    await db.query("select set_next_recurring_override($1,'2026-12-30','skip',null,null,null)",[rule]);
    expect((await run("2026-12-30")).rows[0].count).toBe(0);
    const old = (await db.query<{ id: string }>(
      "insert into transactions(household_id,created_by,type,amount,date,account_id,category_id) values ($1,$2,'income',100,'2027-01-13',$3,$4) returning id",
      [home,user,cash,cat],
    )).rows[0].id;
    await db.query("select set_next_recurring_override($1,'2027-01-14','link',null,null,$2)",[rule,old]);
    expect((await run("2027-01-14")).rows[0].count).toBe(0);
    expect((await db.query("select date::text,recurring_on::text,amount::text from transactions where recurring_rule_id=$1",[rule])).rows)
      .toEqual([{ date:"2026-12-13",recurring_on:"2026-12-14",amount:"110.00" }]);
    expect((await db.query("select next_run_date::text from recurring_rules where id=$1",[rule])).rows)
      .toEqual([{ next_run_date:"2027-01-30" }]);
  } finally { await db.exec("rollback"); }
});

it("prepara provisiones de calendario sin ingresos y conserva una ocurrencia por fecha", async () => {
  await db.exec("begin");
  try {
    const bank = (await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Efectivo calendario','cash',100) returning id",
      [home, user],
    )).rows[0].id;
    const fund = (await db.query<{ id: string }>(
      "insert into savings_goals(household_id,created_by,name,type,target_amount,account_id) values ($1,$2,'Fondo mensual','provision',200,$3) returning id",
      [home, user, bank],
    )).rows[0].id;
    await db.query("select configure_income_provision($1,null,'2027-01-31','fixed',40,true,1,'monthly')", [fund]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    expect((await db.query(
      "select scheduled_on::text,income_id,applied::text from income_provision_entries where goal_id=$1 order by scheduled_on", [fund],
    )).rows).toEqual([
      { scheduled_on: "2027-01-31", income_id: null, applied: "40.00" },
      { scheduled_on: "2027-02-28", income_id: null, applied: "40.00" },
    ]);
    expect((await db.query("select next_date::text from income_provision_rules where goal_id=$1", [fund])).rows).toEqual([{ next_date: "2027-03-31" }]);
    expect((await db.query(
      "select s.goal_name,s.account_name,s.scheduled_on::text from transactions t cross join lateral movement_provision_source(t.id) s where t.savings_goal_id=$1 order by s.scheduled_on",
      [fund],
    )).rows).toEqual([
      { goal_name: "Fondo mensual", account_name: "Efectivo calendario", scheduled_on: "2027-01-31" },
      { goal_name: "Fondo mensual", account_name: "Efectivo calendario", scheduled_on: "2027-02-28" },
    ]);
  } finally { await db.exec("rollback"); }
});

it("aparta el 15 y al cierre del mes para una provisión automática", async () => {
  await db.exec("begin");
  try {
    const { rows: [bank] } = await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type,opening_balance) values ($1,$2,'Cuenta quincenal','cash',100) returning id",
      [home, user],
    );
    const { rows: [fund] } = await db.query<{ id: string }>(
      "insert into savings_goals(household_id,created_by,name,type,target_amount,account_id) values ($1,$2,'Provisión quincenal','provision',100,$3) returning id",
      [home, user, bank.id],
    );
    await db.query("select configure_income_provision($1,null,'2027-01-16','fixed',10,true,1,'semi_monthly')", [fund.id]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    expect((await db.query(
      "select scheduled_on::text,applied::text from income_provision_entries where goal_id=$1 order by scheduled_on",
      [fund.id],
    )).rows).toEqual([
      { scheduled_on: "2027-01-31", applied: "10.00" },
      { scheduled_on: "2027-02-15", applied: "10.00" },
      { scheduled_on: "2027-02-28", applied: "10.00" },
    ]);
  } finally { await db.exec("rollback"); }
});

it("registra aportes automáticos a una provisión virtual hasta alcanzar su objetivo", async () => {
  await db.exec("begin");
  try {
    const { rows: [fund] } = await db.query<{ id: string }>(
      "insert into savings_goals(household_id,created_by,name,type,target_amount) values ($1,$2,'Fondo virtual','provision',25) returning id",
      [home, user],
    );
    await db.query("select configure_income_provision($1,null,'2027-02-15','fixed',20,true,1,'semi_monthly')", [fund.id]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    await db.query("select prepare_income_provisions($1,'2027-02-28')", [home]);
    expect((await db.query(
      "select e.scheduled_on::text,t.amount::text,t.account_id,t.destination_account_id from income_provision_entries e join income_provision_movements m on m.entry_id=e.id join transactions t on t.id=m.contribution_id where e.goal_id=$1 order by e.scheduled_on",
      [fund.id],
    )).rows).toEqual([
      { scheduled_on: "2027-02-15", amount: "20.00", account_id: null, destination_account_id: null },
      { scheduled_on: "2027-02-28", amount: "5.00", account_id: null, destination_account_id: null },
    ]);
    await db.query("select configure_income_provision_with_cap($1,null,'2027-02-15','fixed',20,true,1,'semi_monthly',true)", [fund.id]);
    await db.query("select prepare_income_provisions($1,'2027-03-31')", [home]);
    await db.query("select prepare_income_provisions($1,'2027-03-31')", [home]);
    expect((await db.query("select scheduled_on::text,applied::text from income_provision_entries where goal_id=$1 and scheduled_on>='2027-03-01' order by scheduled_on", [fund.id])).rows)
      .toEqual([{ scheduled_on: "2027-03-15", applied: "20.00" }, { scheduled_on: "2027-03-31", applied: "20.00" }]);
  } finally {
    await db.exec("rollback");
  }
});

it("crea una sola meta desde el proyecto aunque la solicitud se repita", async () => {
  await db.exec("begin");
  try {
    const { rows: [project] } = await db.query<{ id: string }>(
      "insert into projects(household_id,created_by,name,budget) values ($1,$2,'Escapada a la playa',650) returning id",
      [home, user],
    );
    const create = async () => (await db.query<{ id: string }>(
      "select create_project_savings_goal($1,'Viaje a la playa',650,null,null) id", [project.id],
    )).rows[0].id;
    const id = await create();
    expect(await create()).toBe(id);
    expect((await db.query(
      `select g.id,g.target_amount::text from savings_goals g join project_savings_goals l on l.goal_id=g.id
       where l.project_id=$1`, [project.id],
    )).rows).toEqual([{ id, target_amount: "650.00" }]);
    expect((await db.query("select id from savings_goals where name='Viaje a la playa'")).rows).toHaveLength(1);
    expect((await db.query("select id from transactions where savings_goal_id=$1", [id])).rows).toHaveLength(0);
  } finally { await db.exec("rollback"); }
});

it("al cambiar de mes conserva o libera el sobrante según la regla y mantiene el historial", async () => {
  await db.exec("begin");
  try {
    const funds = (await db.query<{ id: string; monthly_cycle_mode: string }>(
      `insert into savings_goals(household_id,created_by,name,type,target_amount,target_date,cycle_start,cadence,monthly_cycle_mode)
       select $1,$2,mode,'provision',200,'2027-01-31','2027-01-01','mensual',mode
       from (values ('carry'),('release')) modes(mode) returning id,monthly_cycle_mode`, [home, user],
    )).rows;
    await db.query(
      `insert into transactions(household_id,created_by,type,amount,date,savings_goal_id)
       select $1,$2,'goal_contribution',40,'2027-01-28',id from unnest($3::uuid[]) id`,
      [home, user, funds.map((fund) => fund.id)],
    );
    await db.query("select prepare_income_provisions($1,'2027-02-01')", [home]);
    await db.query("select prepare_income_provisions($1,'2027-02-01')", [home]);
    expect((await db.query(
      `select g.monthly_cycle_mode,g.cycle_start::text,g.target_date::text,
              sum(case when t.type='goal_contribution' then t.amount else -t.amount end)::text balance,
              count(t.id)::int entries
       from savings_goals g join transactions t on t.savings_goal_id=g.id
       where g.id=any($1::uuid[]) group by g.id order by g.monthly_cycle_mode`, [funds.map((fund) => fund.id)],
    )).rows).toEqual([
      { monthly_cycle_mode: "carry", cycle_start: "2027-02-01", target_date: "2027-02-28", balance: "40.00", entries: 1 },
      { monthly_cycle_mode: "release", cycle_start: "2027-02-01", target_date: "2027-02-28", balance: "0.00", entries: 2 },
    ]);
  } finally { await db.exec("rollback"); }
});

it("respeta las unidades de una compra al vincularla a un préstamo existente", async () => {
  await db.exec("begin");
  try {
    const { rows: [card] } = await db.query<{ id: string }>(
      `insert into accounts(household_id,created_by,name,type,credit_limit,statement_closing_day,payment_due_day)
       values ($1,$2,'Tarjeta compras prestadas','credit_card',500,7,25) returning id`, [home, user],
    );
    const item = "00000000-0000-4000-8000-000000000067";
    const units = (quantity: number) => JSON.stringify([{ item_id: item, quantity }]);
    const { rows: [purchase] } = await db.query<{ id: string }>(
      `insert into transactions(household_id,created_by,type,amount,date,account_id,category_id,purchase_items)
       select $1,$2,'expense',40,'2026-12-06',$3,id,$4::jsonb from categories
       where household_id=$1 and type='expense' limit 1 returning id`,
      [home, user, card.id, JSON.stringify([{ id: item, name: "Café", quantity: 4, unitCents: 1000 }])],
    );
    const { rows: [loan] } = await db.query<{ id: string }>(
      "select loan_create_with_balance_effect('Ana',20,'2026-12-06',null,null,$1,true) id", [card.id],
    );
    await db.query("select save_loan_purchase_reference($1,$2,null,null,$3::jsonb)", [loan.id, purchase.id, units(2)]);
    expect((await db.query("select amount::text from loan_purchase_references where loan_id=$1", [loan.id])).rows).toEqual([{ amount: "20.00" }]);
    await db.query("select prepare_card_notifications('2026-12-18 15:00Z')");
    expect((await db.query("select condition_key from user_notifications where finance_card_id=$1 and is_active", [card.id])).rows).toEqual([{ condition_key: "due:2026-12-25:7" }]);
    await db.exec("savepoint check_units");
    await expect(db.query("select loan_create_from_purchases(null,'2026-12-06',null,null,$1::jsonb)", [
      JSON.stringify([{ purchase_id: purchase.id, item_id: item, quantity: 3 }]),
    ])).rejects.toThrow("supera las unidades disponibles");
    await db.exec("rollback to check_units");
    const { rows: [cash] } = await db.query<{ id: string }>(
      "insert into accounts(household_id,created_by,name,type) values ($1,$2,'Cuenta del abono','cash') returning id", [home, user],
    );
    await db.query("select loan_repay($1,5,'2026-12-17',$2)", [loan.id, cash.id]);
    const linked = (await db.query<{ id: string }>(
      "select id from loan_purchase_reference_items where loan_id=$1", [loan.id],
    )).rows[0].id;
    const { rows: [itemPayment] } = await db.query<{ id: string }>("select repay_loan_reference_items($1,'2026-12-18',$2,$3::jsonb) id", [
      loan.id, cash.id, JSON.stringify([{ loan_item_id: linked, amount_cents: 1500 }]),
    ]);
    expect((await db.query("select recovered_amount::text from loans where id=$1", [loan.id])).rows).toEqual([{ recovered_amount: "20.00" }]);
    expect((await db.query("select (loan_reference_items($1)->0->>'pendingCents') remaining", [loan.id])).rows).toEqual([{ remaining: "500" }]);
    await db.query("select prepare_card_notifications('2026-12-18 15:00Z')");
    expect((await db.query("select is_active from user_notifications where finance_card_id=$1", [card.id])).rows).toEqual([{ is_active: true }]);
    await db.query("select edit_loan_repayment($1,15,'2026-12-19',$2,'Corrección',$3::jsonb)", [
      itemPayment.id, cash.id, JSON.stringify([{ loan_item_id: linked, amount_cents: 1200 }]),
    ]);
    expect((await db.query("select recovered_amount::text,status from loans where id=$1", [loan.id])).rows)
      .toEqual([{ recovered_amount: "17.00", status: "active" }]);
    expect((await db.query("select amount::text,date::text,notes from transactions where id=$1", [itemPayment.id])).rows)
      .toEqual([{ amount: "12.00", date: "2026-12-19", notes: "Corrección" }]);
  } finally { await db.exec("rollback"); }
});

describe("raites", () => {
  const bank = "00000000-0000-4000-8000-000000000022";
  const bankBalance = async () =>
    Number((await db.query<{ b: string }>("select balance::text b from account_balances() where account_id=$1", [bank])).rows[0].b);

  it("marca y desmarca días, congela la tarifa y registra pagos como ingreso en la cuenta", async () => {
    const person = (await db.query<{ id: string }>("select ride_person_save(null,'Ana',4) id")).rows[0].id;
    for (const d of ["2026-12-01", "2026-12-02", "2026-12-03"])
      expect((await db.query<{ marked: boolean }>("select ride_toggle($1,$2) marked", [person, d])).rows[0].marked).toBe(true);
    expect((await db.query<{ marked: boolean }>("select ride_toggle($1,'2026-12-02') marked", [person])).rows[0].marked).toBe(false);
    await db.query("select ride_person_save($1,'Ana',5)", [person]); // sube la tarifa: lo ya registrado no cambia
    await db.query("select ride_toggle($1,'2026-12-04')", [person]);
    const rides = await db.query<{ d: string; a: string }>("select date::text d, amount::text a from rides where person_id=$1 order by date", [person]);
    expect(rides.rows).toEqual([
      { d: "2026-12-01", a: "4.00" },
      { d: "2026-12-03", a: "4.00" },
      { d: "2026-12-04", a: "5.00" },
    ]);

    const cat = (await db.query<{ id: string }>("select id from categories where household_id=$1 and type='income' limit 1", [home])).rows[0].id;
    const before = await bankBalance();
    const tx = (await db.query<{ id: string }>("select ride_pay($1,5,'2026-12-05',$2,$3) id", [person, bank, cat])).rows[0].id;
    expect(await bankBalance()).toBeCloseTo(before + 5);
    const income = (await db.query<{ type: string; description: string }>("select type::text, description from transactions where id=$1", [tx])).rows[0];
    expect(income).toEqual({ type: "income", description: "Pago de raites · Ana" });

    const pay = (await db.query<{ id: string }>("select id from ride_payments where transaction_id=$1", [tx])).rows[0].id;
    await db.query("select ride_payment_delete($1)", [pay]);
    expect(await bankBalance()).toBeCloseTo(before);
    expect((await db.query<{ n: number }>("select count(*)::int n from ride_payments where person_id=$1", [person])).rows[0].n).toBe(0);

    await expect(
      db.query("select ride_pay($1,5,'2026-12-05','00000000-0000-4000-8000-000000000021',$2)", [person, cat]),
    ).rejects.toThrow("Elige la cuenta donde te pagaron");
  });
});

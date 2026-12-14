"use client";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { ChevronLeft, ChevronRight, Copy, MessageCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import { MoneyInput } from "@/components/ui/money-input";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatUSD } from "@/lib/format";
import { deleteRidePayment, payRides, saveRidePerson, toggleRide } from "../actions";
import type { RidesData } from "../queries";
import { rideBalance, rideStatement, statementText } from "../statement";

const field = "border-input bg-background h-10 w-full rounded-lg border px-3 text-sm";
const primary = "bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium disabled:opacity-50";
const WEEK = ["L", "M", "M", "J", "V", "S", "D"];

const shiftMonth = (month: string, by: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};
const monthLabel = (month: string) =>
  new Date(`${month}-15T12:00:00`).toLocaleDateString("es", { month: "long", year: "numeric" });

function Feedback({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error) return <p role="alert" className="text-destructive text-sm">{state.error}</p>;
  if (state?.ok) return <p role="status" className="text-income text-sm">{state.ok}</p>;
  return null;
}

/** Calendario del mes: tocar un día marca o desmarca el raite (al instante). */
function RideCalendar({
  personId,
  month,
  marked,
  today,
  editable,
}: {
  personId: string;
  month: string;
  marked: Set<string>;
  today: string;
  editable: boolean;
}) {
  const [optimistic, flip] = useOptimistic(marked, (set: Set<string>, date: string) => {
    const next = new Set(set);
    if (next.has(date)) next.delete(date);
    else next.add(date);
    return next;
  });
  const [, start] = useTransition();
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7; // lunes primero
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + 1);
  const maxDay = limit.toISOString().slice(0, 10);

  return (
    <div className="grid grid-cols-7 gap-1.5 text-center">
      {WEEK.map((w, i) => (
        <span key={i} className="text-muted-foreground text-xs font-medium">{w}</span>
      ))}
      {Array.from({ length: offset }, (_, i) => <span key={`b${i}`} />)}
      {Array.from({ length: days }, (_, i) => {
        const date = `${month}-${String(i + 1).padStart(2, "0")}`;
        const on = optimistic.has(date);
        const disabled = !editable || date > maxDay;
        return (
          <button
            key={date}
            type="button"
            aria-pressed={on}
            aria-label={`${i + 1} de ${monthLabel(month)}${on ? ": raite marcado" : ""}`}
            disabled={disabled}
            onClick={() =>
              start(async () => {
                flip(date);
                const result = await toggleRide(personId, date);
                if (result.error) toast.error(result.error);
                else toast.success(result.marked ? "Raite registrado." : "Raite quitado.");
              })
            }
            className={`aspect-square rounded-xl text-sm font-medium tabular-nums transition-colors disabled:opacity-40 ${
              on ? "bg-primary text-primary-foreground" : "hover:bg-muted border"
            } ${date === today ? "ring-ring ring-2 ring-offset-1" : ""}`}
          >
            {i + 1}
          </button>
        );
      })}
    </div>
  );
}

function StatementDialog({ name, text }: { name: string; text: string }) {
  const share = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="hover:bg-muted h-10 rounded-lg border px-4 text-sm font-medium">
          Estado de cuenta
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>Estado de cuenta · {name}</DialogTitle>
        <DialogDescription>Revísalo y envíalo como prefieras.</DialogDescription>
        <pre className="bg-muted/50 rounded-xl border p-4 text-sm leading-relaxed whitespace-pre-wrap">{text}</pre>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={`${primary} inline-flex items-center gap-1.5`}
            onClick={() =>
              navigator.clipboard
                .writeText(text)
                .then(() => toast.success("Copiado. Ya lo puedes pegar en el chat."))
                .catch(() => toast.error("No se pudo copiar."))
            }
          >
            <Copy className="size-4" aria-hidden /> Copiar
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
            className="hover:bg-muted inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium"
          >
            <MessageCircle className="size-4" aria-hidden /> WhatsApp
          </a>
          {share && (
            <button
              type="button"
              className="hover:bg-muted inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium"
              onClick={() => navigator.share({ title: `Raites · ${name}`, text }).catch(() => {})}
            >
              <Share2 className="size-4" aria-hidden /> Compartir
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({ data, personId, balance }: { data: RidesData; personId: string; balance: number }) {
  const [state, action, pending] = useConfirmedAction(payRides, undefined);
  const defaultCategory =
    data.categories.find((c) => /raite/i.test(c.name)) ?? data.categories.find((c) => /otros ingresos/i.test(c.name));
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="person_id" value={personId} />
      <label className="grid gap-1 text-sm">
        Monto que te pagó
        <MoneyInput
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
          key={`${personId}-${balance}`}
          defaultValue={balance > 0 ? balance.toFixed(2) : ""}
          className={field}
        />
      </label>
      <label className="grid gap-1 text-sm">
        Fecha
        <input type="date" name="date" max={data.today} defaultValue={data.today} required className={field} />
      </label>
      <label className="grid gap-1 text-sm">
        ¿A qué cuenta entró?
        <select name="account_id" required defaultValue="" className={field}>
          <option value="" disabled>Elige una cuenta</option>
          {data.accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        Categoría de ingreso
        <select name="category_id" required defaultValue={defaultCategory?.id ?? ""} className={field}>
          <option value="" disabled>Elige una categoría</option>
          {data.categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>
      <div className="sm:col-span-2">
        <Feedback state={state} />
      </div>
      <button className={`${primary} sm:col-span-2`} disabled={pending}>
        {pending ? "Guardando…" : "Registrar pago"}
      </button>
    </form>
  );
}

function PersonForm({ person }: { person?: RidesData["people"][number] }) {
  const [state, action, pending] = useConfirmedAction(saveRidePerson, undefined);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
      {person && <input type="hidden" name="id" value={person.id} />}
      <label className="grid gap-1 text-sm">
        Nombre
        <input name="name" required maxLength={100} defaultValue={person?.name} placeholder="Ana" className={field} />
      </label>
      <label className="grid gap-1 text-sm">
        Tarifa por raite
        <MoneyInput name="rate" type="number" inputMode="decimal" min="0.01" step="0.01" required defaultValue={person?.rate ?? 4} className={field} />
      </label>
      <button className={primary} disabled={pending}>{pending ? "…" : person ? "Guardar" : "Agregar"}</button>
      {person && (
        <label className="flex items-center gap-2 text-sm sm:col-span-3">
          <input type="checkbox" name="archived" defaultChecked={person.is_archived} className="accent-primary size-4" />
          Archivar (ya no le doy raites; su historial se conserva)
        </label>
      )}
      <p className="text-muted-foreground text-xs sm:col-span-3">
        Cambiar la tarifa aplica a los raites que marques desde ahora; los anteriores conservan la suya.
      </p>
      <div className="sm:col-span-3">
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function RidesView({ data }: { data: RidesData }) {
  const active = data.people.filter((p) => !p.is_archived);
  const [chosen, setPersonId] = useState("");
  // Si no se ha elegido (o ya no existe), la primera activa: así la primera persona agregada aparece sola.
  const personId = data.people.some((p) => p.id === chosen)
    ? chosen
    : (active[0]?.id ?? data.people[0]?.id ?? "");
  const [month, setMonth] = useState(data.today.slice(0, 7));
  const person = data.people.find((p) => p.id === personId);
  const rides = useMemo(() => data.rides.filter((r) => r.person_id === personId), [data.rides, personId]);
  const payments = useMemo(() => data.payments.filter((p) => p.person_id === personId), [data.payments, personId]);
  const marked = useMemo(() => new Set(rides.map((r) => r.date)), [rides]);
  const balance = rideBalance(rides, payments);
  const st = rideStatement(rides, payments, month);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Raites</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Marca los días que llevaste a alguien, mándale su estado de cuenta y registra sus pagos.
        </p>
      </header>

      {data.people.length > 0 && (
        <nav aria-label="Personas" className="flex flex-wrap gap-2">
          {data.people.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === personId}
              onClick={() => setPersonId(p.id)}
              className={`rounded-full border px-4 py-1.5 text-sm ${p.id === personId ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground"} ${p.is_archived ? "opacity-60" : ""}`}
            >
              {p.name} · {formatUSD(p.rate)}
            </button>
          ))}
        </nav>
      )}

      {person ? (
        <>
          <section className="grid grid-cols-2 gap-3">
            <div className="bg-primary text-primary-foreground rounded-2xl p-5">
              <p className="text-sm opacity-80">{balance >= 0 ? `${person.name} te debe` : "Saldo a su favor"}</p>
              <p className="mt-3 text-3xl font-semibold tabular-nums">{formatUSD(Math.abs(balance))}</p>
            </div>
            <div className="bg-card rounded-2xl border p-5">
              <p className="text-muted-foreground text-sm capitalize">{monthLabel(month)}</p>
              <p className="mt-3 text-3xl font-semibold tabular-nums">{st.monthRides.length}</p>
              <p className="text-muted-foreground text-xs tabular-nums">
                raites · {formatUSD(st.ridesTotal)} · pagado {formatUSD(st.paymentsTotal)}
              </p>
            </div>
          </section>

          <section className="bg-card space-y-4 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-2">
              <button type="button" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(month, -1))} className="hover:bg-muted grid size-9 place-items-center rounded-lg">
                <ChevronLeft className="size-5" />
              </button>
              <h2 className="font-semibold capitalize">{monthLabel(month)}</h2>
              <button type="button" aria-label="Mes siguiente" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= data.today.slice(0, 7)} className="hover:bg-muted grid size-9 place-items-center rounded-lg disabled:opacity-30">
                <ChevronRight className="size-5" />
              </button>
            </div>
            <RideCalendar key={`${personId}-${month}`} personId={personId} month={month} marked={marked} today={data.today} editable={data.canEdit && !person.is_archived} />
            <p className="text-muted-foreground text-xs">Toca un día para marcar o quitar el raite.</p>
            <StatementDialog name={person.name} text={statementText(person.name, st)} />
          </section>

          {data.canPay && (
            <section className="bg-card space-y-4 rounded-2xl border p-5">
              <h2 className="font-semibold">Registrar pago o abono</h2>
              <p className="text-muted-foreground text-sm">
                Entra como ingreso a la cuenta que elijas: sube su saldo y tu patrimonio, y aparece en Movimientos.
              </p>
              <PaymentForm data={data} personId={personId} balance={balance} />
            </section>
          )}

          {payments.length > 0 && (
            <section className="bg-card rounded-2xl border p-5">
              <h2 className="mb-3 font-semibold">Pagos recibidos</h2>
              <ul className="divide-y text-sm">
                {[...payments].reverse().map((p) => (
                  <li key={p.id} className="flex items-center gap-3 py-2">
                    <span className="flex-1 tabular-nums">{p.date}</span>
                    <span className="tabular-nums">{formatUSD(p.amount)}</span>
                    {data.canPay && (
                      <form action={deleteRidePayment}>
                        <input type="hidden" name="payment_id" value={p.id} />
                        <button className="text-muted-foreground hover:text-foreground text-xs underline-offset-4 hover:underline" aria-label={`Quitar pago del ${p.date}`}>
                          Quitar
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.canEdit && (
            <details className="bg-card rounded-2xl border p-5">
              <summary className="cursor-pointer text-sm font-medium">Editar a {person.name}</summary>
              <div className="mt-4">
                <PersonForm key={person.id} person={person} />
              </div>
            </details>
          )}
        </>
      ) : (
        <p className="text-muted-foreground rounded-2xl border border-dashed p-8 text-center text-sm">
          Agrega a la persona a la que le das raites para empezar.
        </p>
      )}

      {data.canEdit && (
        <details className="bg-card rounded-2xl border p-5" open={!data.people.length}>
          <summary className="cursor-pointer text-sm font-medium">Agregar persona</summary>
          <div className="mt-4">
            <PersonForm />
          </div>
        </details>
      )}
    </div>
  );
}

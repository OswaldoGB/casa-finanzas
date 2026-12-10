"use client";

import { FilterPanel } from "@/components/ui/filter-panel";
import { NewLoanDialog } from "@/features/loans/components/new-loan-dialog";
import { ExportButtons } from "@/features/exports/components/export-buttons";
import type { getLoans } from "@/features/loans/queries";
import {
  CreateLoanForm,
  DebtForm,
  DeleteLoanForm,
  EditLoanForm,
  PayDebtForm,
  RepayLoanForm,
  WriteOffLoanForm,
} from "@/features/loans/components/loan-forms";
import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { LoadedLoanItems } from "./loaded-loan-items";
import { LoanRepaymentHistory } from "./loan-repayment-history";
import { PersonStatementDialog } from "./person-statement-dialog";
import { LoanPurchaseReferences } from "./loan-purchase-references";
import { LoanDisclosure } from "./loan-disclosure";
import { useSearchParams } from "next/navigation";
import { formatUSD } from "@/lib/format";
import { decimalToCents } from "@/features/finance/balances";
import { FormSelect } from "@/components/ui/form-select";
import { ActionForm } from "@/features/projects/components/action-form";
import { setLoanPerson } from "@/features/loans/actions";
import {
  LoanPersonForm,
  PersonAvatar,
} from "@/features/loans/components/person-form";
import {
  loanSortOptions,
  organizeLoans,
  readLoanFilters,
  type LoanSort,
} from "@/features/loans/filters";
import type { Loan } from "@/features/loans/schemas";
function LoanCard({
  loan,
  data,
}: {
  loan: Loan;
  data: Awaited<ReturnType<typeof getLoans>>;
}) {
  const owed = loan.direction === "borrowed";
  const linked = loan.has_purchase_items;
  const itemsKey = `${loan.id}:${loan.recovered}`;
  const person = data.people.find((entry) => entry.id === loan.person_id);
  return (
    <article
      id={loan.id}
      className={`bg-card rounded-2xl border p-5 ${loan.overdue ? "border-destructive" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="flex min-w-0 items-center gap-2 font-semibold">
          {person && <PersonAvatar emoji={person.emoji} color={person.color} />}
          <span className="min-w-0 wrap-anywhere">
            {person?.name ?? loan.debtor}
          </span>
        </h3>
        <div className="flex shrink-0 items-center gap-2">
          <span className={`inline-flex items-center gap-1 text-sm ${loan.status === "paid" ? "text-income" : ""}`}>
            {loan.status === "paid" && <CircleCheck className="size-4" aria-hidden />}
            {loan.status === "paid"
              ? owed
                ? "Pagada"
                : "Pagado"
              : loan.status === "written_off"
                ? "Incobrable"
                : loan.overdue
                  ? "Vencido"
                  : "Activo"}
          </span>
          {data.canOperate && loan.status !== "written_off" && (
            <LoanDisclosure
              className="relative"
              summary={
                <summary
                  aria-label="Editar préstamo"
                  title="Editar préstamo"
                  className="bg-muted hover:bg-muted/70 cursor-pointer rounded-md px-2 py-1 text-sm"
                >
                  ✎
                </summary>
              }
            >
              <div className="bg-card absolute top-9 right-0 z-10 w-80 rounded-xl border p-3 shadow-lg">
                {owed ? (
                  <DebtForm debt={loan} today={data.today} />
                ) : (
                  <EditLoanForm
                    loan={loan}
                    accounts={data.sourceAccounts}
                    linked={linked}
                  />
                )}
              </div>
            </LoanDisclosure>
          )}
        </div>
      </div>
      {person && person.name !== loan.debtor && (
        <p className="text-muted-foreground mt-1 text-xs">
          Nombre registrado: {loan.debtor}
        </p>
      )}
      <p className="mt-3 text-2xl font-semibold">{formatUSD(loan.pending)}</p>
      <p className="text-muted-foreground mt-1 text-sm">
        {owed
          ? `Te prestó ${formatUSD(loan.amount)} · Abonado ${formatUSD(loan.recovered)}`
          : `Prestado ${formatUSD(loan.lent)} · Recuperado ${formatUSD(loan.recovered)}`}
      </p>
      <p className="text-muted-foreground mt-2 text-xs">
        Fecha: {loan.date}
        {loan.expected_payment_date
          ? ` · ${owed ? "Pagar antes de" : "Pago esperado"}: ${loan.expected_payment_date}`
          : ""}
      </p>
      {!owed && !linked && loan.source_account_name && (
        <p className="text-muted-foreground mt-2 text-xs">
          Origen: {loan.source_account_name}
          {loan.source_account_type === "credit_card"
            ? " · Tarjeta de crédito"
            : ""}
          {loan.already_recorded
            ? " · Ya incluido en el saldo al registrarlo"
            : ""}
        </p>
      )}
      {loan.notes && (
        <p className="mt-3 text-sm whitespace-pre-wrap">{loan.notes}</p>
      )}
      {!owed && data.canViewTransactions && (
        <LoanDisclosure
          className="mt-4 rounded-xl border p-3"
          summary={
            <summary className="cursor-pointer text-sm font-medium">
              {data.canOperate
                ? "Vincular compra y revisar corte"
                : "Compras y vencimientos vinculados"}
            </summary>
          }
        >
          <LoanPurchaseReferences
            loanId={loan.id}
            principal={loan.amount}
            pending={loan.pending}
            alreadyRecorded={loan.already_recorded}
            today={data.today}
            canEdit={data.canOperate}
          />
        </LoanDisclosure>
      )}
      {linked && (
        <LoanDisclosure
          className="mt-4 rounded-xl border p-3"
          summary={
            <summary className="cursor-pointer text-sm font-medium">
              Compras, ítems y abonos
            </summary>
          }
        >
          <LoadedLoanItems key={itemsKey} loanId={loan.id}>
            {(items) => (
              <ul className="mt-2 divide-y">
                {items.map((item) => (
                  <li key={item.id} className="grid gap-1 py-2 text-sm">
                    <Link
                      href={`/transactions/${item.purchaseId}`}
                      className="text-primary hover:underline"
                    >
                      {item.name}
                    </Link>
                    <span className="text-muted-foreground">
                      {item.quantity} × {formatUSD(item.unitCents / 100)} ·
                      Pendiente {formatUSD(item.pendingCents / 100)}
                    </span>
                    {item.payments.map((payment) => (
                      <Link
                        key={payment.transactionId}
                        href={`/transactions/${payment.transactionId}`}
                        className="text-primary text-xs hover:underline"
                      >
                        Abono {formatUSD(payment.cents / 100)}
                        {payment.date && ` · Fecha del abono ${payment.date}`}
                        {payment.createdAt &&
                          ` · Registrado ${new Intl.DateTimeFormat("es-SV", { dateStyle: "short", timeStyle: "short", timeZone: data.timezone }).format(new Date(payment.createdAt))}`}
                      </Link>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </LoadedLoanItems>
        </LoanDisclosure>
      )}
      {data.canEdit && data.people.length > 0 && (
        <LoanDisclosure
          className="mt-4"
          summary={
            <summary className="cursor-pointer text-sm">
              {person ? "Cambiar persona vinculada" : "Vincular a una persona"}
            </summary>
          }
        >
          <ActionForm
            action={setLoanPerson}
            label="Guardar vínculo"
            className="mt-3 max-w-sm space-y-2"
          >
            <input type="hidden" name="id" value={loan.id} />
            <label htmlFor={`person-${loan.id}`} className="text-sm">
              Persona del catálogo
            </label>
            <FormSelect
              key={loan.person_id ?? "manual"}
              id={`person-${loan.id}`}
              name="person_id"
              defaultValue={loan.person_id ?? "manual"}
              placeholder="Elige una persona"
              options={[
                ...(!linked
                  ? [{ value: "manual", label: "Sin vincular" }]
                  : []),
                ...data.people.map(({ id, name, emoji, color }) => ({
                  value: id,
                  label: name,
                  leading: <PersonAvatar emoji={emoji} color={color} />,
                })),
              ]}
            />
          </ActionForm>
        </LoanDisclosure>
      )}
      {loan.status === "active" && (
        <>
          {data.canOperate && loan.pending > 0 && (
            <LoanDisclosure
              className="mt-4"
              summary={
                <summary className="cursor-pointer text-sm">
                  Registrar abono
                </summary>
              }
            >
              <div className="mt-3">
                {!owed && data.canViewTransactions && (
                  <LoadedLoanItems key={`${itemsKey}-references`} loanId={loan.id} references>
                    {(items) => items.some((item) => item.pendingCents > 0) && (
                      <div className="mb-4 rounded-xl border p-3">
                        <h4 className="mb-2 text-sm font-medium">Abonar a ítems de compras vinculadas</h4>
                        <RepayLoanForm loan={loan} items={items} today={data.today} accounts={data.depositAccounts} references />
                      </div>
                    )}
                  </LoadedLoanItems>
                )}
                {owed ? (
                  <PayDebtForm
                    debt={loan}
                    today={data.today}
                    accounts={data.sourceAccounts}
                  />
                ) : linked ? (
                  <LoadedLoanItems key={itemsKey} loanId={loan.id}>
                    {(items) => (
                      <RepayLoanForm
                        loan={loan}
                        items={items}
                        today={data.today}
                        accounts={data.depositAccounts}
                      />
                    )}
                  </LoadedLoanItems>
                ) : (
                  <RepayLoanForm
                    loan={loan}
                    items={[]}
                    today={data.today}
                    accounts={data.depositAccounts}
                  />
                )}
              </div>
            </LoanDisclosure>
          )}
          {data.canEdit && !owed && <WriteOffLoanForm loan={loan} />}
        </>
      )}
      <LoanRepaymentHistory
        id={loan.id}
        name={person?.name ?? loan.debtor}
        timezone={data.timezone}
        borrowed={owed}
        accounts={data.canOperate ? (owed ? data.sourceAccounts : data.depositAccounts) : []}
      />
      {data.canOperate && <DeleteLoanForm loan={loan} />}
    </article>
  );
}

function LoanHistory({
  loans,
  data,
  title = "Saldados e incobrables",
}: {
  loans: Loan[];
  data: Awaited<ReturnType<typeof getLoans>>;
  title?: string;
}) {
  if (loans.length === 0) return null;

  return (
    <LoanDisclosure
      className="bg-card rounded-xl border p-4"
      summary={
        <summary className="cursor-pointer text-sm font-semibold">
          {title}{" "}
          <span className="text-muted-foreground font-normal">
            ({loans.length})
          </span>
        </summary>
      }
    >
      <div className="mt-4 space-y-3">
        {loans.map((loan) => (
          <LoanCard key={loan.id} loan={loan} data={data} />
        ))}
      </div>
    </LoanDisclosure>
  );
}

function PersonLoanList({
  loans,
  data,
  sort,
}: {
  loans: Loan[];
  data: Awaited<ReturnType<typeof getLoans>>;
  sort: LoanSort;
}) {
  const { current, paid } = organizeLoans(loans, "all", sort);

  return (
    <>
      {current.map((loan) => (
        <LoanCard key={loan.id} loan={loan} data={data} />
      ))}
      <LoanHistory loans={paid} data={data} />
    </>
  );
}

function LoansByPerson({
  data,
}: {
  data: Awaited<ReturnType<typeof getLoans>>;
}) {
  const loansByPerson = new Map<string | null, Loan[]>();
  for (const loan of data.loans) {
    const personId = loan.person_id ?? null;
    const group = loansByPerson.get(personId);
    if (group) group.push(loan);
    else loansByPerson.set(personId, [loan]);
  }
  const unlinked = loansByPerson.get(null) ?? [];
  const params = useSearchParams();
  const { sort } = readLoanFilters({ sort: params.get("sort") ?? undefined });
  return (
    <section aria-label="Préstamos por persona" className="space-y-4">
      <label
        className="flex items-center gap-2 text-sm"
        htmlFor="person-loan-sort"
      >
        Ordenar por
        <select
          id="person-loan-sort"
          value={sort}
          onChange={(event) => {
            const next = new URLSearchParams(window.location.search);
            next.set("sort", event.target.value);
            window.history.replaceState(
              null,
              "",
              `${window.location.pathname}?${next}`,
            );
          }}
          className="border-input bg-background h-10 rounded-lg border px-3 text-sm"
        >
          {loanSortOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {data.canEdit && (
        <LoanDisclosure
          className="bg-card rounded-2xl border p-4"
          summary={
            <summary className="cursor-pointer font-semibold">
              Agregar persona
            </summary>
          }
        >
          <LoanPersonForm />
        </LoanDisclosure>
      )}
      {data.people.length === 0 && (
        <p className="text-muted-foreground text-sm">
          Todavía no hay personas en el catálogo.
        </p>
      )}
      {data.people.map((person) => {
        const loans = loansByPerson.get(person.id) ?? [];
        const pending = (direction: Loan["direction"]) =>
          loans.reduce(
            (total, loan) =>
              total +
              (loan.direction === direction ? decimalToCents(loan.pending) : 0),
            0,
          ) / 100;
        return (
          <LoanDisclosure
            key={person.id}
            className="bg-card rounded-2xl border p-4"
            summary={
              <summary className="cursor-pointer">
                <span className="inline-flex items-center gap-2 align-middle font-semibold">
                  <PersonAvatar emoji={person.emoji} color={person.color} />
                  {person.name}
                </span>
                <span className="text-muted-foreground mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>
                    Me debe{" "}
                    <strong className="text-foreground tabular-nums">
                      {formatUSD(pending("lent"))}
                    </strong>
                  </span>
                  <span>
                    Le debo{" "}
                    <strong className="text-foreground tabular-nums">
                      {formatUSD(pending("borrowed"))}
                    </strong>
                  </span>
                </span>
              </summary>
            }
          >
            <div className="mt-4 space-y-3">
              {data.canEdit && (
                <LoanDisclosure
                  className="rounded-xl border p-3"
                  summary={
                    <summary className="cursor-pointer text-sm">
                      Cambiar emoji y color
                    </summary>
                  }
                >
                  <LoanPersonForm person={person} />
                </LoanDisclosure>
              )}
              {data.canViewTransactions && loans.length > 0 && (
                <PersonStatementDialog person={person.id} today={data.today} />
              )}
              {loans.length ? (
                <PersonLoanList loans={loans} data={data} sort={sort} />
              ) : (
                <p className="text-muted-foreground text-sm">
                  Todavía no hay préstamos vinculados.
                </p>
              )}
            </div>
          </LoanDisclosure>
        );
      })}
      {unlinked.length > 0 && (
        <LoanDisclosure
          className="bg-card rounded-2xl border p-4"
          summary={
            <summary className="cursor-pointer font-semibold">
              Sin persona vinculada ({unlinked.length})
            </summary>
          }
        >
          <div className="mt-4 space-y-3">
            <PersonLoanList loans={unlinked} data={data} sort={sort} />
          </div>
        </LoanDisclosure>
      )}
    </section>
  );
}

export function LoansView({
  data,
}: {
  data: Awaited<ReturnType<typeof getLoans>>;
}) {
  const params = useSearchParams();
  const { filter, sort } = readLoanFilters({
    filter: params.get("filter") ?? undefined,
    sort: params.get("sort") ?? undefined,
  });
  const owed = params.get("tab") === "debo";
  const byPerson = params.get("tab") === "personas";
  const loans = data.loans.filter(
    (l) => l.direction === (owed ? "borrowed" : "lent"),
  );
  const organized = organizeLoans(byPerson ? [] : loans, filter, sort);
  const tab = (value: string, label: string, active: boolean) => (
    <Link
      href={value ? `/loans?tab=${value}` : "/loans"}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        const href = value ? `/loans?tab=${value}` : "/loans";
        if (href !== window.location.pathname + window.location.search) {
          window.history.pushState(null, "", href);
        }
      }}
      aria-current={active ? "page" : undefined}
      className={`rounded-lg px-4 py-1.5 text-sm ${active ? "bg-background text-foreground shadow-xs" : "text-muted-foreground"}`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Préstamos y deudas</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          {byPerson
            ? "Consulta los saldos y préstamos de cada persona."
            : owed
              ? "Lo que te prestaron o pagaron por ti, y lo que vas abonando."
              : "El dinero que prestas y lo que has recuperado."}
        </p>
      </header>
      <nav
        aria-label="Préstamos y deudas"
        className="bg-muted inline-flex flex-wrap rounded-xl p-1"
      >
        {tab("", "Me deben", !owed && !byPerson)}
        {tab("debo", "Debo", owed)}
        {tab("personas", "Por persona", byPerson)}
      </nav>
      <div className="mt-4">
        <NewLoanDialog title={owed ? "Nueva deuda" : "Nuevo préstamo"}>
          {owed ? (
            data.canEdit ? (
              <DebtForm today={data.today} people={data.people} />
            ) : (
              <p className="text-muted-foreground text-sm">
                Necesitas permiso de edición en préstamos.
              </p>
            )
          ) : data.canOperate ? (
            <CreateLoanForm
              today={data.today}
              sourceAccounts={data.sourceAccounts}
              people={data.people}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Necesitas permiso de edición en préstamos y movimientos para
              registrar dinero prestado.
            </p>
          )}
        </NewLoanDialog>
      </div>
      <div key={byPerson ? "people" : owed ? "owed" : "lent"} className="tab-arrival space-y-4">
      {byPerson ? (
        <LoansByPerson data={data} />
      ) : (
        <>
          <ExportButtons target="loans" />
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              {
                name: owed ? "Me prestaron" : "Prestado",
                value: loans.reduce(
                  (n, l) => n + (owed ? l.amount : l.lent),
                  0,
                ),
              },
              {
                name: owed ? "Abonado" : "Recuperado",
                value: loans.reduce((n, l) => n + l.recovered, 0),
              },
              {
                name: owed ? "Pendiente por pagar" : "Pendiente por cobrar",
                value: loans.reduce((n, l) => n + l.pending, 0),
              },
            ].map((item) => (
              <section
                key={item.name}
                className="bg-card rounded-2xl border p-5"
              >
                <h2 className="text-muted-foreground text-sm">{item.name}</h2>
                <p className="mt-3 text-2xl font-semibold tabular-nums">
                  {formatUSD(item.value)}
                </p>
              </section>
            ))}
          </div>
          <div>
            <section className="space-y-4" aria-label="Préstamos">
              <FilterPanel>
                <form
                  key={`${owed}-${filter}-${sort}`}
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const query = new URLSearchParams();
                    new FormData(event.currentTarget).forEach((value, name) =>
                      query.set(name, String(value)),
                    );
                    window.history.pushState(null, "", `/loans?${query}`);
                  }}
                >
                  {owed && <input type="hidden" name="tab" value="debo" />}
                  <label className="grid gap-1 text-sm" htmlFor="loan-filter">
                    Ver
                    <select
                      id="loan-filter"
                      name="filter"
                      defaultValue={filter}
                      className="border-input bg-background h-10 rounded-lg border px-3 text-sm"
                    >
                      <option value="all">Pendientes</option>
                      <option value="active">Activos sin abonos</option>
                      <option value="partial">Parciales</option>
                      <option value="paid">Pagados</option>
                    </select>
                  </label>
                  <label className="grid gap-1 text-sm" htmlFor="loan-sort">
                    Ordenar por
                    <select
                      id="loan-sort"
                      name="sort"
                      defaultValue={sort}
                      className="border-input bg-background h-10 rounded-lg border px-3 text-sm"
                    >
                      {loanSortOptions.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className="bg-primary text-primary-foreground h-10 rounded-lg px-4 text-sm font-medium">
                    Aplicar
                  </button>
                </form>
              </FilterPanel>
              <div className="flex items-center justify-between gap-3 pt-2">
                <h2 className="font-semibold">
                  {owed ? "Por pagar" : "Por cobrar"}
                </h2>
                <span className="text-muted-foreground text-sm">
                  {organized.current.length}
                </span>
              </div>
              {filter !== "paid" &&
                (organized.current.length ? (
                  organized.current.map((loan) => (
                    <LoanCard key={loan.id} loan={loan} data={data} />
                  ))
                ) : (
                  <p className="bg-card text-muted-foreground rounded-2xl border p-6 text-sm">
                    {owed
                      ? "No debes nada en este filtro."
                      : "No hay préstamos en este filtro."}
                  </p>
                ))}
              {filter === "paid" && !organized.paid.length && (
                <p className="bg-card text-muted-foreground rounded-2xl border p-6 text-sm">
                  No hay registros saldados ni incobrables.
                </p>
              )}
              <LoanHistory
                loans={organized.paid}
                data={data}
                title={
                  owed
                    ? "Deudas pagadas e incobrables"
                    : "Préstamos saldados e incobrables"
                }
              />
            </section>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

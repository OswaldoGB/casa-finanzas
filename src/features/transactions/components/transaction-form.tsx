"use client";

import { toast } from "sonner";
import { uploadReceipt, validateReceipt } from "@/features/attachments/upload";
import { MoneyInput } from "@/components/ui/money-input";

import { useEffect, useRef, useState } from "react";
import { useConfirmedAction } from "@/components/ui/use-confirmed-action";
import type { Transaction } from "../queries";
import { formatUSD } from "@/lib/format";
import { loadTransferBalances, saveTransaction } from "../actions";
import { FormSelect } from "@/components/ui/form-select";
import { CategoryIcon } from "@/features/catalogs/components/category-icon";
import { PurchaseItemsFields } from "./purchase-items-fields";
import { readPurchaseItems } from "../purchase-items";
import { methodForAccount } from "@/features/catalogs/payment-defaults";

type Options = {
  canStagePurchases?: boolean;
  today: string;
  accounts: { id: string; name: string; type?: string; is_archived: boolean }[];
  categories: {
    id: string;
    name: string;
    type: "income" | "expense";
    color: string;
    icon: string;
    is_archived: boolean;
  }[];
  methods: {
    id: string;
    name: string;
    type?: string;
    account_id?: string | null;
    is_archived: boolean;
  }[];
  projects: { id: string; name: string; status: string }[];
};

export function TransactionForm({
  transaction,
  options,
  quick = false,
  rememberDefaults = false,
  onSuccess,
}: {
  transaction?: Transaction;
  options: Options;
  quick?: boolean;
  rememberDefaults?: boolean;
  onSuccess?: (message: string) => void;
}) {
  const attachment = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useConfirmedAction(
    async (
      previous: Awaited<ReturnType<typeof saveTransaction>>,
      form: FormData,
    ) => {
      const file = attachment.current?.files?.[0];
      if (file) {
        try {
          validateReceipt(file);
        } catch (cause) {
          return {
            error:
              cause instanceof Error ? cause.message : "Comprobante inválido.",
          };
        }
      }
      const result = await saveTransaction(previous, form);
      if (result?.transactionId && file) {
        try {
          await uploadReceipt(result.transactionId, file);
        } catch {
          toast.warning(
            "El movimiento se guardó. Puedes volver a adjuntar el comprobante desde el detalle.",
          );
        }
      }
      return result;
    },
    undefined,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<"income" | "expense" | "transfer">(
    transaction?.type === "income" || transaction?.type === "transfer"
      ? transaction.type
      : "expense",
  );
  const [balances, setBalances] = useState<Record<string, number>>();
  const [balancesError, setBalancesError] = useState(false);
  const transferring = type === "transfer";
  useEffect(() => {
    if (!transferring) return;
    let active = true;
    loadTransferBalances().then((result) => {
      if (active) {
        setBalances(result);
        setBalancesError(false);
      }
    }).catch(() => {
      if (active) setBalancesError(true);
    });
    return () => { active = false; };
  }, [transferring]);
  const [accountId, setAccountId] = useState(transaction?.account_id ?? "");
  const [destinationId, setDestinationId] = useState(
    transaction?.destination_account_id ?? "",
  );
  const [categoryId, setCategoryId] = useState(transaction?.category_id ?? "");
  const [methodId, setMethodId] = useState(
    transaction?.payment_method_id ?? "",
  );
  const restoredDefaults = useRef(false);
  const error = (field: string) => state?.fieldErrors?.[field]?.[0];
  const field =
    "border-input bg-background h-11 w-full rounded-lg border px-3 text-sm";
  const accounts = options.accounts.filter(
    (item) =>
      !item.is_archived ||
      item.id === transaction?.account_id ||
      item.id === transaction?.destination_account_id,
  );
  function transferBalance(account: (typeof accounts)[number]) {
    return transferring && ["checking", "savings", "cash"].includes(account.type ?? "")
      ? balances?.[account.id] : undefined;
  }
  const source = accounts.find((account) => account.id === accountId);
  const sourceBalance = source ? transferBalance(source) : undefined;
  function accountOption(account: (typeof accounts)[number]) {
    const balance = transferBalance(account);
    return { value: account.id, label: balance === undefined ? account.name : `${account.name} · ${formatUSD(balance)}` };
  }

  const categories = options.categories.filter(
    (item) =>
      item.type === type &&
      (!item.is_archived || item.id === transaction?.category_id),
  );
  const methods = options.methods.filter(
    (item) => !item.is_archived || item.id === transaction?.payment_method_id,
  );
  useEffect(() => {
    if (
      restoredDefaults.current ||
      !(quick || rememberDefaults) ||
      !formRef.current
    )
      return;
    restoredDefaults.current = true;
    try {
      const saved = JSON.parse(
        localStorage.getItem("transaction-quick-defaults") ?? "{}",
      ) as Record<string, string>;
      const frame = requestAnimationFrame(() => {
        if (options.accounts.some((account) => account.id === saved.account_id))
          setAccountId(saved.account_id);
        if (
          options.categories.some(
            (category) => category.id === saved.category_id,
          )
        )
          setCategoryId(saved.category_id);
        if (
          options.methods.some(
            (method) => method.id === saved.payment_method_id,
          )
        )
          setMethodId(saved.payment_method_id);
      });
      return () => cancelAnimationFrame(frame);
    } catch {
      /* Browser storage may be unavailable. */
    }
  }, [quick, rememberDefaults, options]);
  useEffect(() => {
    if (state?.ok) onSuccess?.(state.ok);
  }, [onSuccess, state]);
  return (
    <form
      ref={formRef}
      action={action}
      onSubmit={(event) => {
        if (!(quick || rememberDefaults)) return;
        try {
          const data = new FormData(event.currentTarget);
          localStorage.setItem(
            "transaction-quick-defaults",
            JSON.stringify(
              Object.fromEntries(
                ["account_id", "category_id", "payment_method_id"].map(
                  (name) => [name, String(data.get(name) ?? "")],
                ),
              ),
            ),
          );
        } catch {
          /* Browser storage may be unavailable. */
        }
      }}
      className="grid gap-4"
      noValidate
    >
      {transaction && <input type="hidden" name="id" value={transaction.id} />}
      <div className="grid gap-1">
        <label htmlFor="transaction-amount" className="text-sm font-medium">
          Monto (USD)
        </label>
        <MoneyInput
          ref={amountRef}
          id="transaction-amount"
          name="amount"
          type="number"
          inputMode="decimal"
          min="0.01"
          step="0.01"
          required
          defaultValue={transaction?.amount ?? ""}
          className={`${field} text-xl font-semibold tabular-nums`}
        />
        {error("amount") && (
          <p className="text-destructive text-xs">{error("amount")}</p>
        )}
      </div>
      <div className="grid gap-1">
        <label htmlFor="transaction-type" className="text-sm font-medium">
          Tipo
        </label>
        <FormSelect
          id="transaction-type"
          name="type"
          value={type}
          onValueChange={(value) => {
            setType(value as typeof type);
            setCategoryId("");
          }}
          placeholder="Seleccionar tipo"
          options={[
            { value: "expense", label: "Gasto" },
            { value: "income", label: "Ingreso" },
            { value: "transfer", label: "Transferencia" },
          ]}
        />
      </div>
      <div className="grid gap-1">
        <label htmlFor="transaction-date" className="text-sm font-medium">
          Fecha
        </label>
        <input
          id="transaction-date"
          name="date"
          type="date"
          required
          defaultValue={transaction?.date ?? options.today}
          className={field}
        />
        {error("date") && (
          <p className="text-destructive text-xs">{error("date")}</p>
        )}
      </div>
      <div className="grid gap-1">
        <label htmlFor="transaction-account" className="text-sm font-medium">
          {type === "transfer" ? "Cuenta origen" : "Cuenta"}
        </label>
        <FormSelect
          id="transaction-account"
          name="account_id"
          value={accountId}
          onValueChange={(value) => {
            setAccountId(value);
            if (value === destinationId) setDestinationId("");
            // Tarjeta → "Tarjeta de crédito", banco → "Transferencia"… (se puede cambiar).
            const method = methodForAccount(
              accounts.find((item) => item.id === value),
              options.methods,
            );
            if (method) setMethodId(method);
          }}
          placeholder="Seleccionar cuenta"
          options={accounts.map(accountOption)}
        />
        {transferring && (
          <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs" aria-live="polite">
            {sourceBalance !== undefined
              ? <span>Saldo actual de origen: <strong className="text-foreground tabular-nums">{formatUSD(sourceBalance)}</strong></span>
              : balancesError ? <span>No se pudieron consultar los saldos.</span>
                : !balances ? <span>Consultando saldos…</span> : null}
            {!transaction && sourceBalance !== undefined && sourceBalance > 0 && (
              <button type="button" className="text-primary rounded-md border px-2 py-1 font-medium hover:bg-muted"
                onClick={() => { if (amountRef.current) amountRef.current.value = sourceBalance.toFixed(2); }}>
                Usar saldo completo
              </button>
            )}
          </div>
        )}
        {error("account_id") && (
          <p className="text-destructive text-xs">{error("account_id")}</p>
        )}
      </div>
      {type === "transfer" ? (
        <div className="grid gap-1">
          <label
            htmlFor="transaction-destination"
            className="text-sm font-medium"
          >
            Cuenta destino
          </label>
          <FormSelect
            id="transaction-destination"
            name="destination_account_id"
            value={destinationId}
            onValueChange={setDestinationId}
            placeholder="Seleccionar cuenta"
            options={accounts
              .filter((item) => item.id !== accountId)
              .map(accountOption)}
          />
          {error("destination_account_id") && (
            <p className="text-destructive text-xs">
              {error("destination_account_id")}
            </p>
          )}
        </div>
      ) : (
        <>
          <input type="hidden" name="destination_account_id" value="" />
          <div className="grid gap-1">
            <label
              htmlFor="transaction-category"
              className="text-sm font-medium"
            >
              Categoría
            </label>
            <FormSelect
              id="transaction-category"
              name="category_id"
              value={categoryId}
              onValueChange={setCategoryId}
              placeholder="Seleccionar categoría"
              options={categories.map((item) => ({
                value: item.id,
                label: item.name,
                leading: <CategoryIcon icon={item.icon} color={item.color} />,
              }))}
            />
            {error("category_id") && (
              <p className="text-destructive text-xs">{error("category_id")}</p>
            )}
          </div>
          <div className="grid gap-1">
            <label htmlFor="transaction-method" className="text-sm font-medium">
              Método de pago
            </label>
            <FormSelect
              id="transaction-method"
              name="payment_method_id"
              value={methodId}
              onValueChange={setMethodId}
              placeholder="Sin especificar"
              options={methods.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
            />
            {error("payment_method_id") && (
              <p className="text-destructive text-xs">
                {error("payment_method_id")}
              </p>
            )}
          </div>
        </>
      )}
      {type === "transfer" && (
        <>
          <input type="hidden" name="category_id" value="" />
          <input type="hidden" name="payment_method_id" value="" />
        </>
      )}
      <div className="grid gap-1">
        <label
          htmlFor="transaction-description"
          className="text-sm font-medium"
        >
          Descripción
        </label>
        <input
          id="transaction-description"
          name="description"
          maxLength={240}
          defaultValue={transaction?.description ?? ""}
          placeholder="¿Qué fue?"
          className={field}
        />
        {error("description") && (
          <p className="text-destructive text-xs">{error("description")}</p>
        )}
      </div>
      {!quick && (
        <label className="grid gap-1 text-sm">
          Proyecto opcional
          <FormSelect
            name="project_id"
            defaultValue={transaction?.project_id ?? ""}
            placeholder="Sin proyecto"
            options={options.projects
              .filter(
                (item) =>
                  item.status !== "archived" ||
                  item.id === transaction?.project_id,
              )
              .map((item) => ({ value: item.id, label: item.name }))}
          />
        </label>
      )}
      {quick && <input type="hidden" name="project_id" value="" />}
      {!quick && (
        <div className="grid gap-1">
          <label htmlFor="transaction-notes" className="text-sm font-medium">
            Notas
          </label>
          <textarea
            id="transaction-notes"
            name="notes"
            rows={3}
            defaultValue={transaction?.notes ?? ""}
            className="border-input bg-background rounded-lg border px-3 py-2 text-sm"
          />
        </div>
      )}
      {quick && <input type="hidden" name="notes" value="" />}
      {!transaction && !quick && type === "expense" && options.canStagePurchases &&
        options.accounts.some((account) => account.id === accountId && account.type === "credit_card") && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="stage_purchase" />
            Dejar esta compra staged
          </label>
        )}
      {!quick && type === "expense" && (
        <>
          <label className="grid gap-1 text-sm font-medium">
            Lugar de compra
            <input
              name="purchase_place"
              maxLength={120}
              defaultValue={transaction?.purchase_place ?? ""}
              className={field}
            />
          </label>
          <PurchaseItemsFields
            initial={readPurchaseItems(transaction?.purchase_items)}
            onUseTotal={(totalCents) => {
              if (!amountRef.current) return;
              amountRef.current.value = (totalCents / 100).toFixed(2);
              toast.success("El monto del movimiento se actualizó.");
            }}
          />
        </>
      )}
      {!quick && (
        <label className="grid gap-1 text-sm font-medium">
          Adjuntar comprobante
          <input
            ref={attachment}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="border-input bg-background w-full rounded-lg border p-2 text-sm"
          />
        </label>
      )}
      {state?.error && (
        <p role="alert" className="text-destructive text-sm">
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-income text-sm">
          {state.ok}
        </p>
      )}
      <button
        disabled={pending}
        className="bg-primary text-primary-foreground h-11 rounded-lg px-4 text-sm font-medium disabled:opacity-50"
      >
        {pending
          ? "Guardando…"
          : transaction
            ? "Guardar cambios"
            : "Guardar movimiento"}
      </button>
    </form>
  );
}

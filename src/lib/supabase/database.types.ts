import type {
  InventoryTables,
  InventoryFunctions,
} from "./inventory-local.types";
import type { Database as GeneratedDatabase } from "./database.generated";
import type {
  ReminderTables,
  ReminderFunctions,
} from "./reminders-local.types";
export type {
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
  Enums,
  CompositeTypes,
} from "./database.generated";
export { Constants } from "./database.generated";

// PostgreSQL functions accept NULL for these optional business references;
// the generator does not infer argument nullability from function bodies.
type Functions = GeneratedDatabase["public"]["Functions"];
type LoanPeopleTable = {
  Row: {
    id: string;
    household_id: string;
    name: string;
    emoji: string;
    color: string;
  };
  Insert: {
    id?: string;
    household_id: string;
    name: string;
    emoji?: string;
    color?: string;
  };
  Update: { emoji?: string; color?: string };
  Relationships: [];
};
type ReadOnlyTable<T, R extends object[] = []> = {
  Row: T;
  Insert: never;
  Update: never;
  Relationships: R;
};
type LoanPurchaseTables = {
  loan_purchase_items: ReadOnlyTable<{
    id: string;
    loan_id: string;
    purchase_id: string;
    item_id: string;
    name: string;
    quantity: number;
    unit_cents: number;
  }, [
    {
      foreignKeyName: "loan_purchase_items_purchase_id_fkey";
      columns: ["purchase_id"];
      isOneToOne: false;
      referencedRelation: "transactions";
      referencedColumns: ["id"];
    },
  ]>;
  loan_item_repayments: ReadOnlyTable<
    { loan_item_id: string; transaction_id: string; amount_cents: number },
    [
      {
        foreignKeyName: "loan_item_repayments_transaction_id_fkey";
        columns: ["transaction_id"];
        isOneToOne: false;
        referencedRelation: "transactions";
        referencedColumns: ["id"];
      },
      {
        foreignKeyName: "loan_item_repayments_loan_item_id_fkey";
        columns: ["loan_item_id"];
        isOneToOne: false;
        referencedRelation: "loan_purchase_items";
        referencedColumns: ["id"];
      },
    ]
  >;
};
type LoanPeopleFunctions = {
  loan_delete: { Args: { p_loan_id: string }; Returns: string[] };
  assert_loan_purchases_removable: {
    Args: { p_ids: string[] };
    Returns: undefined;
  };

  loan_create_from_purchases: {
    Args: {
      p_person_id: string;
      p_date: string;
      p_expected_payment_date: string | null;
      p_notes: string | null;
      p_items: import("./database.generated").Json;
    };
    Returns: string;
  };
  loan_create_with_purchase_references: {
    Args: LoanPeopleFunctions["loan_create_from_purchases"]["Args"] & { p_amounts: import("./database.generated").Json };
    Returns: string;
  };
  loan_repay_items: {
    Args: {
      p_loan_id: string;
      p_date: string;
      p_account_id: string;
      p_items: import("./database.generated").Json;
    };
    Returns: string;
  };
  loan_set_person: {
    Args: { p_loan_id: string; p_person_id: string | null };
    Returns: undefined;
  };
  loan_create_for_person: {
    Args: {
      p_person_id: string;
      p_direction: "lent" | "borrowed";
      p_amount: number;
      p_date: string;
      p_expected_payment_date?: string;
      p_notes?: string;
      p_account_id?: string;
      p_already_recorded?: boolean;
    };
    Returns: string;
  };
};
type NullableArgs<F extends { Args: object }, K extends keyof F["Args"]> = Omit<
  F,
  "Args"
> & {
  Args: Omit<F["Args"], K> & { [P in K]: F["Args"][P] | null };
};
type LoanPurchaseReference = {
  loan_id: string; purchase_id: string; household_id: string; amount: number; closes_on: string | null;
};

type PurchasePlan = { id: string; household_id: string; track_id: string; account_id: string; planned_on: string; amount: number; fixed: boolean; automatic_by: string | null; automatic_to: string | null; automatic_transfer_id: string | null; automatic_error: string | null };

type IncomeProvisionRule = { goal_id: string; household_id: string; income_rule_id: string | null; starts_on: string; calculation: "fixed" | "percent" | "target"; value: number; automatic: boolean; priority: number; frequency: import("@/features/finance/recurrence").RecurrenceFrequency | null; next_date: string | null; next_advance_on: string | null; uncapped: boolean };
type IncomeProvisionEntry = { id: string; household_id: string; goal_id: string; income_id: string | null; scheduled_on: string; requested: number; applied: number; pending: number };

type RecurringOverride = {
  rule_id: string; household_id: string; scheduled_on: string;
  operation: "reschedule" | "skip" | "link"; effective_on: string; amount: number | null; linked_transaction_id: string | null;
};

type Overrides = {
  edit_loan_repayment: { Args: { p_id: string; p_amount: number; p_date: string; p_account_id: string; p_notes: string; p_items?: { loan_item_id: string; amount_cents: number }[] }; Returns: undefined };
  correct_installment_first_cut: { Args: { p_plan_id: string; p_close: string }; Returns: undefined };
  loan_reference_items: { Args: { p_loan_id: string }; Returns: import("@/features/loans/queries").LoanItem[] };
  repay_loan_reference_items: { Args: { p_loan_id: string; p_account_id: string; p_date: string; p_items: { loan_item_id: string; amount_cents: number }[] }; Returns: string };
  create_project_savings_goal: {
    Args: { p_project_id: string; p_name: string; p_amount: number; p_target_date: string | null; p_account_id: string | null };
    Returns: string;
  };
  set_next_recurring_override: {
    Args: { p_rule_id: string; p_slot: string; p_operation: string; p_effective_on: string | null; p_amount: number | null; p_link: string | null };
    Returns: undefined;
  };
  process_household_recurring: { Args: { p_household: string; p_today: string }; Returns: number };
  configure_income_provision: {
    Args: { p_goal_id: string; p_rule_id: string | null; p_starts_on: string | null; p_calculation: string | null; p_value: number | null; p_automatic: boolean; p_priority: number; p_frequency?: NonNullable<IncomeProvisionRule["frequency"]> };
    Returns: undefined;
  };
  create_scheduled_provision: {
    Args: Omit<Overrides["configure_income_provision_with_cap"]["Args"], "p_goal_id"> & { p_fund: import("./database.generated").Json };
    Returns: string;
  };
  configure_income_provision_with_cap: {
    Args: { p_goal_id: string; p_rule_id: string | null; p_starts_on: string; p_calculation: string; p_value: number; p_automatic: boolean; p_priority: number; p_frequency: IncomeProvisionRule["frequency"]; p_uncapped: boolean };
    Returns: undefined;
  };
  advance_calendar_provision: { Args: { p_goal_id: string; p_slot: string; p_date: string | null }; Returns: undefined };
  apply_income_provision: { Args: { p_id: string }; Returns: number };
  prepare_income_provisions: { Args: { p_household: string; p_today: string }; Returns: undefined };

  project_staged_purchase_plans: { Args: Record<never, never>; Returns: import("./database.generated").Json };
  staged_purchase_due_on: { Args: { p_track_id: string }; Returns: string | null };
  installment_patrimony_movements: {
    Args: { p_from?: string; p_to?: string; p_account?: string };
    Returns: { plan_id: string; purchase_id: string | null; booked_on: string; purchase_on: string; description: string; purchase_amount: number; amount: number; card_name: string; due_on: string; installment: number; total_installments: number; installment_amount: number }[];
  };
  staged_patrimony_movements: {
    Args: { p_from?: string; p_to?: string; p_account?: string };
    Returns: { plan_id: string; purchase_id: string; booked_on: string; purchase_on: string; description: string; purchase_amount: number; amount: number; card_name: string; source_name: string | null; due_on: string | null }[];
  };
  movement_provision_source: {
    Args: { p_transaction_id: string };
    Returns: { goal_name: string; account_name: string | null; scheduled_on: string | null; income_id: string | null; income_description: string | null }[];
  };
  process_automatic_staged_payments: { Args: { p_household: string; p_today: string }; Returns: number };
  save_staged_purchase_schedule_automatic: {
    Args: { p_track_id: string; p_account_id: string; p_installments: { id: string; date: string; amount: number }[]; p_destination: string | null };
    Returns: undefined;
  };
  save_staged_purchase_schedule_with_mode: {
    Args: { p_track_id: string; p_account_id: string; p_installments: { id: string; date: string; amount: number }[]; p_fixed: boolean | null };
    Returns: undefined;
  };
  save_staged_purchase_schedule: {
    Args: { p_track_id: string; p_account_id: string; p_installments: { id: string; date: string; amount: number }[] };
    Returns: undefined;
  };
  save_staged_purchase_plan: {
    Args: { p_id: string; p_track_id: string; p_account_id: string | null; p_planned_on: string | null; p_amount: number | null };
    Returns: string;
  };
  confirm_staged_purchase_plan: { Args: { p_id: string; p_paid_on: string }; Returns: string };

  set_card_purchase_staged: { Args: { p_transaction_id: string; p_staged: boolean }; Returns: string | null };
  set_staged_purchase_cut: { Args: { p_track_id: string; p_closes_on: string | null }; Returns: undefined };
  staged_purchase_totals: { Args: Record<never, never>; Returns: Record<string, number> };
  assign_existing_card_payment_to_purchase: { Args: { p_track_id: string; p_payment_id: string; p_amount: number }; Returns: undefined };
  save_loan_purchase_reference: {
    Args: { p_loan_id: string; p_purchase_id: string; p_amount: number | null; p_closes_on?: string; p_units?: { item_id: string; quantity: number }[] };
    Returns: undefined;
  };
  report_period_comparison: {
    Args: { p_from: string; p_to: string };
    Returns: import("./database.generated").Json;
  };
  analytics_account_totals: {
    Args: { p_date: string; p_card_closes: Record<string, string> | null };
    Returns: Record<
      string,
      {
        balance: number | null;
        unpaid: number | null;
        future_installments: number | null;
      }
    >;
  };
  assign_shopping_list_project: NullableArgs<
    Functions["assign_shopping_list_project"],
    "p_project_id"
  >;
  create_trip_activity_item: NullableArgs<
    Functions["create_trip_activity_item"],
    "p_estimated_price"
  >;
  record_shopping_purchase: NullableArgs<
    Functions["record_shopping_purchase"],
    "p_group_id" | "p_payment_method_id"
  >;
  record_trip_expense: NullableArgs<
    Functions["record_trip_expense"],
    "p_method_id"
  >;
  save_trip: NullableArgs<Functions["save_trip"], "p_project_id">;
};
type ProjectSavingsLink = { project_id: string; goal_id: string; household_id: string };

export type Database = Omit<GeneratedDatabase, "public"> & {
  public: Omit<GeneratedDatabase["public"], "Functions" | "Tables"> & {
    Tables: GeneratedDatabase["public"]["Tables"] &
      ReminderTables &
      InventoryTables &
      LoanPurchaseTables & {
        loan_people: LoanPeopleTable;
        recurring_occurrence_overrides: { Row: RecurringOverride; Insert: never; Update: never; Relationships: [] };
        income_provision_rules: { Row: IncomeProvisionRule; Insert: never; Update: never; Relationships: [] };
        income_provision_entries: { Row: IncomeProvisionEntry; Insert: never; Update: never; Relationships: [] };

        staged_purchase_plans: { Row: PurchasePlan; Insert: never; Update: never; Relationships: [] };
        loan_purchase_reference_items: ReadOnlyTable<
          { loan_id: string; purchase_id: string; item_id: string; quantity: number },
          [{
            foreignKeyName: "loan_purchase_reference_items_loan_id_purchase_id_fkey";
            columns: ["loan_id", "purchase_id"];
            isOneToOne: false;
            referencedRelation: "loan_purchase_references";
            referencedColumns: ["loan_id", "purchase_id"];
          }]
        >;
        loan_purchase_references: {
          Row: LoanPurchaseReference;
          Insert: never;
          Update: never;
          Relationships: [{
            foreignKeyName: "loan_purchase_references_purchase_id_household_id_fkey";
            columns: ["purchase_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          }];
        };
        project_savings_goals: {
          Row: ProjectSavingsLink;
          Insert: ProjectSavingsLink;
          Update: Partial<ProjectSavingsLink>;
          Relationships: [];
        };
      };
    Functions: Omit<Functions, keyof Overrides> &
      Overrides &
      ReminderFunctions &
      InventoryFunctions &
      LoanPeopleFunctions & {
        assign_goal_expenses_to_project: {
          Args: { p_project_id: string; p_expense_ids: string[] };
          Returns: number;
        };
      };
  };
};

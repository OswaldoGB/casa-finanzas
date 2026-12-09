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
  }>;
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
type Overrides = {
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

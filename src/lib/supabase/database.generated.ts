export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      accounts: {
        Row: {
          sort_rank: number
          card_last_four: string | null;
          card_network: string | null;
          card_product: string | null;
          color: string;
          created_at: string;
          created_by: string;
          credit_limit: number | null;
          household_id: string;
          icon: string;
          id: string;
          institution: string;
          is_archived: boolean;
          name: string;
          opening_balance: number;
          payment_due_day: number | null;
          statement_closing_day: number | null;
          type: Database["public"]["Enums"]["account_type"];
          updated_at: string;
        };
        Insert: {
          card_last_four?: string | null;
          card_network?: string | null;
          card_product?: string | null;
          color?: string;
          created_at?: string;
          created_by: string;
          credit_limit?: number | null;
          household_id: string;
          icon?: string;
          id?: string;
          institution?: string;
          is_archived?: boolean;
          name: string;
          opening_balance?: number;
          payment_due_day?: number | null;
          statement_closing_day?: number | null;
          type: Database["public"]["Enums"]["account_type"];
          updated_at?: string;
        };
        Update: {
          card_last_four?: string | null;
          card_network?: string | null;
          card_product?: string | null;
          color?: string;
          created_at?: string;
          created_by?: string;
          credit_limit?: number | null;
          household_id?: string;
          icon?: string;
          id?: string;
          institution?: string;
          is_archived?: boolean;
          name?: string;
          opening_balance?: number;
          payment_due_day?: number | null;
          statement_closing_day?: number | null;
          type?: Database["public"]["Enums"]["account_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "accounts_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "accounts_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      attachments: {
        Row: {
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          storage_transaction_id: string | null;
          transaction_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          mime_type: string;
          size_bytes: number;
          storage_path: string;
          storage_transaction_id?: string | null;
          transaction_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          mime_type?: string;
          size_bytes?: number;
          storage_path?: string;
          storage_transaction_id?: string | null;
          transaction_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attachments_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "attachments_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attachments_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      budgets: {
        Row: {
          amount: number;
          carry_over: boolean;
          category_id: string;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          month: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          carry_over?: boolean;
          category_id: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          month: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          carry_over?: boolean;
          category_id?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          month?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "budgets_category_id_household_id_fkey";
            columns: ["category_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "budgets_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "budgets_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      card_installment_payment_allocations: {
        Row: {
          amount: number;
          card_payment_id: string;
          created_at: string;
          household_id: string;
          id: string;
          statement_installment_id: string;
        };
        Insert: {
          amount: number;
          card_payment_id: string;
          created_at?: string;
          household_id: string;
          id?: string;
          statement_installment_id: string;
        };
        Update: {
          amount?: number;
          card_payment_id?: string;
          created_at?: string;
          household_id?: string;
          id?: string;
          statement_installment_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_installment_payment_allo_card_payment_id_household_id_fkey";
            columns: ["card_payment_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_payments";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_installment_payment_allo_statement_installment_id_hou_fkey";
            columns: ["statement_installment_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_statement_installments";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_installment_payment_allocations_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      card_installment_plans: {
        Row: {
          amount: number;
          card_id: string;
          created_at: string;
          created_by: string;
          first_close: string;
          household_id: string;
          id: string;
          installments: number;
          name: string;
          original_amount: number | null;
          paid_installments: number;
          purchase_date: string;
          transaction_id: string | null;
        };
        Insert: {
          amount: number;
          card_id: string;
          created_at?: string;
          created_by: string;
          first_close: string;
          household_id: string;
          id: string;
          installments: number;
          name: string;
          original_amount?: number | null;
          paid_installments?: number;
          purchase_date: string;
          transaction_id?: string | null;
        };
        Update: {
          amount?: number;
          card_id?: string;
          created_at?: string;
          created_by?: string;
          first_close?: string;
          household_id?: string;
          id?: string;
          installments?: number;
          name?: string;
          original_amount?: number | null;
          paid_installments?: number;
          purchase_date?: string;
          transaction_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "card_installment_plans_card_id_household_id_fkey";
            columns: ["card_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_installment_plans_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_installment_plans_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "card_installment_plans_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      card_purchase_tracks: {
        Row: {
          staged: boolean;
          assigned_closes_on: string | null;
          card_id: string;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          transaction_id: string;
        };
        Insert: {
          staged?: boolean;
          assigned_closes_on?: string | null;
          card_id: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          transaction_id: string;
        };
        Update: {
          staged?: boolean;
          assigned_closes_on?: string | null;
          card_id?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          transaction_id?: string;
        };
        Relationships: [];
      };
      card_purchase_track_payments: {
        Row: {
          amount: number;
          card_payment_id: string;
          created_at: string;
          household_id: string;
          track_id: string;
        };
        Insert: {
          amount: number;
          card_payment_id: string;
          created_at?: string;
          household_id: string;
          track_id: string;
        };
        Update: {
          amount?: number;
          card_payment_id?: string;
          created_at?: string;
          household_id?: string;
          track_id?: string;
        };
        Relationships: [];
      };
      card_payments: {
        Row: {
          card_id: string;
          created_at: string;
          created_by: string;
          date: string;
          household_id: string;
          id: string;
        };
        Insert: {
          card_id: string;
          created_at?: string;
          created_by: string;
          date: string;
          household_id: string;
          id: string;
        };
        Update: {
          card_id?: string;
          created_at?: string;
          created_by?: string;
          date?: string;
          household_id?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_payments_card_id_household_id_fkey";
            columns: ["card_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_payments_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_payments_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      card_statement_allocations: {
        Row: {
          amount: number;
          card_payment_id: string;
          created_at: string;
          household_id: string;
          id: string;
          statement_id: string;
        };
        Insert: {
          amount: number;
          card_payment_id: string;
          created_at?: string;
          household_id: string;
          id?: string;
          statement_id: string;
        };
        Update: {
          amount?: number;
          card_payment_id?: string;
          created_at?: string;
          household_id?: string;
          id?: string;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_statement_allocations_card_payment_id_household_id_fkey";
            columns: ["card_payment_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_payments";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_statement_allocations_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "card_statement_allocations_statement_id_household_id_fkey";
            columns: ["statement_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_statements";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      card_statement_installments: {
        Row: {
          amount: number;
          close_date: string;
          created_at: string;
          due_date: string;
          household_id: string;
          id: string;
          installment: number;
          plan_id: string;
          statement_id: string;
        };
        Insert: {
          amount: number;
          close_date: string;
          created_at?: string;
          due_date: string;
          household_id: string;
          id?: string;
          installment: number;
          plan_id: string;
          statement_id: string;
        };
        Update: {
          amount?: number;
          close_date?: string;
          created_at?: string;
          due_date?: string;
          household_id?: string;
          id?: string;
          installment?: number;
          plan_id?: string;
          statement_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_statement_installments_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "card_statement_installments_plan_id_household_id_fkey";
            columns: ["plan_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_installment_plans";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_statement_installments_statement_id_household_id_fkey";
            columns: ["statement_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_statements";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      card_statements: {
        Row: {
          app_total: number;
          bank_cash_due: number;
          card_id: string;
          closes_on: string;
          created_at: string;
          created_by: string;
          due_on: string;
          household_id: string;
          id: string;
          note: string;
          starts_on: string;
          updated_at: string;
        };
        Insert: {
          app_total: number;
          bank_cash_due: number;
          card_id: string;
          closes_on: string;
          created_at?: string;
          created_by: string;
          due_on: string;
          household_id: string;
          id: string;
          note?: string;
          starts_on: string;
          updated_at?: string;
        };
        Update: {
          app_total?: number;
          bank_cash_due?: number;
          card_id?: string;
          closes_on?: string;
          created_at?: string;
          created_by?: string;
          due_on?: string;
          household_id?: string;
          id?: string;
          note?: string;
          starts_on?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "card_statements_card_id_household_id_fkey";
            columns: ["card_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_statements_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "card_statements_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          color: string;
          created_at: string;
          created_by: string;
          household_id: string;
          icon: string;
          id: string;
          is_archived: boolean;
          name: string;
          parent_id: string | null;
          sort_order: number;
          type: Database["public"]["Enums"]["category_type"];
          updated_at: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          icon?: string;
          id?: string;
          is_archived?: boolean;
          name: string;
          parent_id?: string | null;
          sort_order?: number;
          type: Database["public"]["Enums"]["category_type"];
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          icon?: string;
          id?: string;
          is_archived?: boolean;
          name?: string;
          parent_id?: string | null;
          sort_order?: number;
          type?: Database["public"]["Enums"]["category_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "categories_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "categories_parent_id_household_id_fkey";
            columns: ["parent_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      households: {
        Row: {
          created_at: string;
          currency: string;
          id: string;
          name: string;
          timezone: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          currency?: string;
          id?: string;
          name: string;
          timezone?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          currency?: string;
          id?: string;
          name?: string;
          timezone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      inventory_items: {
        Row: {
          category: string;
          condition: string;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          location: string;
          name: string;
          notes: string;
          photo_path: string | null;
          purchase_date: string | null;
          purchase_price: number | null;
          quantity: number;
          transaction_id: string | null;
          updated_at: string;
          warranty_until: string | null;
        };
        Insert: {
          category?: string;
          condition?: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          location?: string;
          name: string;
          notes?: string;
          photo_path?: string | null;
          purchase_date?: string | null;
          purchase_price?: number | null;
          quantity?: number;
          transaction_id?: string | null;
          updated_at?: string;
          warranty_until?: string | null;
        };
        Update: {
          category?: string;
          condition?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          location?: string;
          name?: string;
          notes?: string;
          photo_path?: string | null;
          purchase_date?: string | null;
          purchase_price?: number | null;
          quantity?: number;
          transaction_id?: string | null;
          updated_at?: string;
          warranty_until?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_items_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "inventory_items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_items_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      loans: {
        Row: {
          person_id: string | null;
          direction: string
          already_recorded: boolean;
          amount: number;
          created_at: string;
          created_by: string;
          date: string;
          debtor: string;
          expected_payment_date: string | null;
          household_id: string;
          id: string;
          notes: string | null;
          recovered_amount: number;
          source_account_id: string | null;
          status: string;
          updated_at: string;
          written_off_at: string | null;
        };
        Insert: {
          person_id?: string | null;
          direction?: string
          already_recorded?: boolean;
          amount: number;
          created_at?: string;
          created_by: string;
          date: string;
          debtor: string;
          expected_payment_date?: string | null;
          household_id: string;
          id?: string;
          notes?: string | null;
          recovered_amount?: number;
          source_account_id?: string | null;
          status?: string;
          updated_at?: string;
          written_off_at?: string | null;
        };
        Update: {
          person_id?: string | null;
          direction?: string
          already_recorded?: boolean;
          amount?: number;
          created_at?: string;
          created_by?: string;
          date?: string;
          debtor?: string;
          expected_payment_date?: string | null;
          household_id?: string;
          id?: string;
          notes?: string | null;
          recovered_amount?: number;
          source_account_id?: string | null;
          status?: string;
          updated_at?: string;
          written_off_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "loans_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "loans_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "loans_source_account_id_household_id_fkey";
            columns: ["source_account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      module_permissions: {
        Row: {
          created_at: string;
          created_by: string;
          household_id: string;
          level: Database["public"]["Enums"]["permission_level"];
          module: Database["public"]["Enums"]["module_name"];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          household_id: string;
          level?: Database["public"]["Enums"]["permission_level"];
          module: Database["public"]["Enums"]["module_name"];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          household_id?: string;
          level?: Database["public"]["Enums"]["permission_level"];
          module?: Database["public"]["Enums"]["module_name"];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "module_permissions_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "module_permissions_user_id_household_id_fkey";
            columns: ["user_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      payment_methods: {
        Row: {
          account_id: string | null;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          is_archived: boolean;
          name: string;
          type: Database["public"]["Enums"]["payment_method_type"];
          updated_at: string;
        };
        Insert: {
          account_id?: string | null;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          is_archived?: boolean;
          name: string;
          type: Database["public"]["Enums"]["payment_method_type"];
          updated_at?: string;
        };
        Update: {
          account_id?: string | null;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          is_archived?: boolean;
          name?: string;
          type?: Database["public"]["Enums"]["payment_method_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payment_methods_account_id_household_id_fkey";
            columns: ["account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "payment_methods_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "payment_methods_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          full_name: string;
          household_id: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          updated_at: string;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          full_name: string;
          household_id: string;
          id: string;
          role?: Database["public"]["Enums"]["app_role"];
          updated_at?: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          full_name?: string;
          household_id?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      projects: {
        Row: {
          budget: number;
          created_at: string;
          created_by: string;
          description: string;
          end_date: string | null;
          household_id: string;
          id: string;
          name: string;
          start_date: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          budget?: number;
          created_at?: string;
          created_by: string;
          description?: string;
          end_date?: string | null;
          household_id: string;
          id?: string;
          name: string;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          budget?: number;
          created_at?: string;
          created_by?: string;
          description?: string;
          end_date?: string | null;
          household_id?: string;
          id?: string;
          name?: string;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "projects_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      recurring_rules: {
        Row: {
          account_id: string | null;
          amount: number;
          category_id: string | null;
          created_at: string;
          created_by: string;
          description: string;
          destination_account_id: string | null;
          end_date: string | null;
          frequency: Database["public"]["Enums"]["recurring_frequency"];
          household_id: string;
          id: string;
          interval_count: number;
          is_active: boolean;
          loan_id: string | null;
          mode: Database["public"]["Enums"]["recurring_mode"];
          name: string;
          next_run_date: string;
          notes: string | null;
          payment_method_id: string | null;
          project_id: string | null;
          savings_goal_id: string | null;
          start_date: string;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at: string;
        };
        Insert: {
          account_id?: string | null;
          amount: number;
          category_id?: string | null;
          created_at?: string;
          created_by: string;
          description?: string;
          destination_account_id?: string | null;
          end_date?: string | null;
          frequency: Database["public"]["Enums"]["recurring_frequency"];
          household_id: string;
          id?: string;
          interval_count?: number;
          is_active?: boolean;
          loan_id?: string | null;
          mode?: Database["public"]["Enums"]["recurring_mode"];
          name: string;
          next_run_date: string;
          notes?: string | null;
          payment_method_id?: string | null;
          project_id?: string | null;
          savings_goal_id?: string | null;
          start_date: string;
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
        };
        Update: {
          account_id?: string | null;
          amount?: number;
          category_id?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string;
          destination_account_id?: string | null;
          end_date?: string | null;
          frequency?: Database["public"]["Enums"]["recurring_frequency"];
          household_id?: string;
          id?: string;
          interval_count?: number;
          is_active?: boolean;
          loan_id?: string | null;
          mode?: Database["public"]["Enums"]["recurring_mode"];
          name?: string;
          next_run_date?: string;
          notes?: string | null;
          payment_method_id?: string | null;
          project_id?: string | null;
          savings_goal_id?: string | null;
          start_date?: string;
          type?: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_project_fk";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_account_id_household_id_fkey";
            columns: ["account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_category_id_household_id_fkey";
            columns: ["category_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_destination_account_id_household_id_fkey";
            columns: ["destination_account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_rules_loan_id_household_id_fkey";
            columns: ["loan_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "loans";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_payment_method_id_household_id_fkey";
            columns: ["payment_method_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "payment_methods";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "recurring_rules_savings_goal_id_household_id_fkey";
            columns: ["savings_goal_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "savings_goals";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      savings_goal_expenses: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string;
          expense_transaction_id: string;
          goal_id: string;
          household_id: string;
          id: string;
          withdrawal_transaction_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          created_by: string;
          expense_transaction_id: string;
          goal_id: string;
          household_id: string;
          id?: string;
          withdrawal_transaction_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string;
          expense_transaction_id?: string;
          goal_id?: string;
          household_id?: string;
          id?: string;
          withdrawal_transaction_id?: string;
        };
        Relationships: [{
          foreignKeyName: "savings_goal_expenses_expense_transaction_id_household_id_fkey";
          columns: ["expense_transaction_id", "household_id"];
          isOneToOne: true;
          referencedRelation: "transactions";
          referencedColumns: ["id", "household_id"];
        }];
      };
      ride_people: {
        Row: {
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          is_archived: boolean;
          name: string;
          rate: number;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          is_archived?: boolean;
          name: string;
          rate?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          is_archived?: boolean;
          name?: string;
          rate?: number;
        };
        Relationships: [];
      };
      ride_payments: {
        Row: {
          amount: number;
          created_at: string;
          date: string;
          household_id: string;
          id: string;
          person_id: string;
          transaction_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          date: string;
          household_id: string;
          id?: string;
          person_id: string;
          transaction_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          date?: string;
          household_id?: string;
          id?: string;
          person_id?: string;
          transaction_id?: string;
        };
        Relationships: [];
      };
      rides: {
        Row: {
          amount: number;
          created_at: string;
          created_by: string;
          date: string;
          household_id: string;
          id: string;
          person_id: string;
        };
        Insert: {
          amount: number;
          created_at?: string;
          created_by: string;
          date: string;
          household_id: string;
          id?: string;
          person_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          created_by?: string;
          date?: string;
          household_id?: string;
          id?: string;
          person_id?: string;
        };
        Relationships: [];
      };
      savings_goals: {
        Row: {
          cadence: string | null
          monthly_cycle_mode: string | null
          cycle_start: string | null
          last_purchase_date: string | null
          last_purchase_transaction_id: string | null
          account_id: string | null;
          color: string;
          created_at: string;
          created_by: string;
          household_id: string;
          icon: string;
          id: string;
          name: string;
          target_amount: number;
          target_date: string | null;
          type: string;
          updated_at: string;
        };
        Insert: {
          cadence?: string | null
          monthly_cycle_mode?: string | null
          cycle_start?: string | null
          last_purchase_date?: string | null
          last_purchase_transaction_id?: string | null
          account_id?: string | null;
          color?: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          icon?: string;
          id?: string;
          name: string;
          target_amount: number;
          target_date?: string | null;
          type?: string;
          updated_at?: string;
        };
        Update: {
          cadence?: string | null
          monthly_cycle_mode?: string | null
          cycle_start?: string | null
          last_purchase_date?: string | null
          last_purchase_transaction_id?: string | null
          account_id?: string | null;
          color?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          icon?: string;
          id?: string;
          name?: string;
          target_amount?: number;
          target_date?: string | null;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "savings_goals_account_id_household_id_fkey";
            columns: ["account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "savings_goals_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "savings_goals_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
        ];
      };
      shopping_items: {
        Row: {
          created_at: string;
          created_by: string;
          estimated_price: number | null;
          household_id: string;
          id: string;
          inventory_item_id: string | null;
          name: string;
          notes: string;
          priority: string;
          sort_order: number;
          status: string;
          target_date: string | null;
          transaction_id: string | null;
          updated_at: string;
          url: string | null;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          estimated_price?: number | null;
          household_id: string;
          id?: string;
          inventory_item_id?: string | null;
          name: string;
          notes?: string;
          priority?: string;
          sort_order?: number;
          status?: string;
          target_date?: string | null;
          transaction_id?: string | null;
          updated_at?: string;
          url?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          estimated_price?: number | null;
          household_id?: string;
          id?: string;
          inventory_item_id?: string | null;
          name?: string;
          notes?: string;
          priority?: string;
          sort_order?: number;
          status?: string;
          target_date?: string | null;
          transaction_id?: string | null;
          updated_at?: string;
          url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_items_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_items_inventory_item_id_household_id_fkey";
            columns: ["inventory_item_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "inventory_items";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_items_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      shopping_list_groups: {
        Row: {
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          is_archived: boolean;
          list_id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          is_archived?: boolean;
          list_id: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          is_archived?: boolean;
          list_id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_list_groups_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_groups_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_list_groups_list_id_household_id_fkey";
            columns: ["list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_lists";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      shopping_list_items: {
        Row: {
          checked: boolean;
          created_at: string;
          created_by: string;
          estimated_price: number | null;
          group_id: string | null;
          household_id: string;
          id: string;
          list_id: string;
          name: string;
          notes: string;
          purchase_id: string | null;
          quantity: number;
          real_price: number | null;
          resolution: string;
          sort_order: number;
          unit: string;
          updated_at: string;
        };
        Insert: {
          checked?: boolean;
          created_at?: string;
          created_by: string;
          estimated_price?: number | null;
          group_id?: string | null;
          household_id: string;
          id?: string;
          list_id: string;
          name: string;
          notes?: string;
          purchase_id?: string | null;
          quantity?: number;
          real_price?: number | null;
          resolution?: string;
          sort_order?: number;
          unit?: string;
          updated_at?: string;
        };
        Update: {
          checked?: boolean;
          created_at?: string;
          created_by?: string;
          estimated_price?: number | null;
          group_id?: string | null;
          household_id?: string;
          id?: string;
          list_id?: string;
          name?: string;
          notes?: string;
          purchase_id?: string | null;
          quantity?: number;
          real_price?: number | null;
          resolution?: string;
          sort_order?: number;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_item_group_fk";
            columns: ["group_id", "list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_list_groups";
            referencedColumns: ["id", "list_id", "household_id"];
          },
          {
            foreignKeyName: "shopping_item_purchase_fk";
            columns: ["purchase_id", "list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_list_purchases";
            referencedColumns: ["id", "list_id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_items_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_list_items_list_id_household_id_fkey";
            columns: ["list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_lists";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      shopping_list_purchases: {
        Row: {
          created_at: string;
          created_by: string;
          group_id: string | null;
          household_id: string;
          id: string;
          list_id: string;
          request_key: string;
          request_payload: Json;
          store_name: string;
          transaction_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          group_id?: string | null;
          household_id: string;
          id?: string;
          list_id: string;
          request_key: string;
          request_payload?: Json;
          store_name?: string;
          transaction_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          group_id?: string | null;
          household_id?: string;
          id?: string;
          list_id?: string;
          request_key?: string;
          request_payload?: Json;
          store_name?: string;
          transaction_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_list_purchases_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_purchases_group_id_list_id_household_id_fkey";
            columns: ["group_id", "list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_list_groups";
            referencedColumns: ["id", "list_id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_purchases_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_list_purchases_list_id_household_id_fkey";
            columns: ["list_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_lists";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_list_purchases_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      shopping_lists: {
        Row: {
          budget: number | null;
          completed_at: string | null;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          name: string;
          project_id: string | null;
          status: string;
          store: string;
          transaction_id: string | null;
          updated_at: string;
        };
        Insert: {
          budget?: number | null;
          completed_at?: string | null;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          name: string;
          project_id?: string | null;
          status?: string;
          store?: string;
          transaction_id?: string | null;
          updated_at?: string;
        };
        Update: {
          budget?: number | null;
          completed_at?: string | null;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          name?: string;
          project_id?: string | null;
          status?: string;
          store?: string;
          transaction_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "shopping_lists_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_lists_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "shopping_lists_project_fk";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "shopping_lists_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      transactions: {
        Row: {
          staged_at_creation: boolean;
          purchase_place: string | null
          purchase_items: Json
          account_id: string | null;
          amount: number;
          card_payment_id: string | null;
          category_id: string | null;
          created_at: string;
          created_by: string;
          date: string;
          description: string;
          destination_account_id: string | null;
          household_id: string;
          id: string;
          loan_id: string | null;
          notes: string | null;
          payment_method_id: string | null;
          project_id: string | null;
          recurring_on: string | null;
          recurring_rule_id: string | null;
          savings_goal_id: string | null;
          status: Database["public"]["Enums"]["transaction_status"];
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at: string;
        };
        Insert: {
          staged_at_creation?: boolean;
          purchase_place?: string | null
          purchase_items?: Json
          account_id?: string | null;
          amount: number;
          card_payment_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by: string;
          date: string;
          description?: string;
          destination_account_id?: string | null;
          household_id: string;
          id?: string;
          loan_id?: string | null;
          notes?: string | null;
          payment_method_id?: string | null;
          project_id?: string | null;
          recurring_on?: string | null;
          recurring_rule_id?: string | null;
          savings_goal_id?: string | null;
          status?: Database["public"]["Enums"]["transaction_status"];
          type: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
        };
        Update: {
          staged_at_creation?: boolean;
          purchase_place?: string | null
          purchase_items?: Json
          account_id?: string | null;
          amount?: number;
          card_payment_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by?: string;
          date?: string;
          description?: string;
          destination_account_id?: string | null;
          household_id?: string;
          id?: string;
          loan_id?: string | null;
          notes?: string | null;
          payment_method_id?: string | null;
          project_id?: string | null;
          recurring_on?: string | null;
          recurring_rule_id?: string | null;
          savings_goal_id?: string | null;
          status?: Database["public"]["Enums"]["transaction_status"];
          type?: Database["public"]["Enums"]["transaction_type"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transactions_account_id_household_id_fkey";
            columns: ["account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_card_payment_id_household_id_fkey";
            columns: ["card_payment_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "card_payments";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_category_id_household_id_fkey";
            columns: ["category_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_destination_account_id_household_id_fkey";
            columns: ["destination_account_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "accounts";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transactions_loan_id_household_id_fkey";
            columns: ["loan_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "loans";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_payment_method_id_household_id_fkey";
            columns: ["payment_method_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "payment_methods";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_project_fk";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_recurring_rule_id_household_id_fkey";
            columns: ["recurring_rule_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "recurring_rules";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "transactions_savings_goal_id_household_id_fkey";
            columns: ["savings_goal_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "savings_goals";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      trip_activities: {
        Row: {
          created_at: string;
          created_by: string;
          date: string;
          household_id: string;
          id: string;
          kind: string;
          location: string;
          notes: string;
          project_id: string;
          sort_order: number;
          time: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          date: string;
          household_id: string;
          id?: string;
          kind: string;
          location?: string;
          notes?: string;
          project_id: string;
          sort_order?: number;
          time?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          date?: string;
          household_id?: string;
          id?: string;
          kind?: string;
          location?: string;
          notes?: string;
          project_id?: string;
          sort_order?: number;
          time?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_activities_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "trip_activities_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_activities_project_id_household_id_fkey";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "trip_details";
            referencedColumns: ["project_id", "household_id"];
          },
        ];
      };
      trip_activity_items: {
        Row: {
          activity_id: string;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          item_id: string;
          project_id: string;
          required_quantity: number;
          unit: string;
          updated_at: string;
        };
        Insert: {
          activity_id: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          item_id: string;
          project_id: string;
          required_quantity: number;
          unit?: string;
          updated_at?: string;
        };
        Update: {
          activity_id?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          item_id?: string;
          project_id?: string;
          required_quantity?: number;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_activity_items_activity_id_project_id_household_id_fkey";
            columns: ["activity_id", "project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "trip_activities";
            referencedColumns: ["id", "project_id", "household_id"];
          },
          {
            foreignKeyName: "trip_activity_items_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "trip_activity_items_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_activity_items_item_id_household_id_fkey";
            columns: ["item_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "shopping_list_items";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      trip_cost_lines: {
        Row: {
          activity_id: string | null;
          category_id: string | null;
          created_at: string;
          created_by: string;
          estimated_price: number | null;
          household_id: string;
          id: string;
          is_settled: boolean;
          name: string;
          project_id: string;
          quantity: number;
          unit: string;
          updated_at: string;
        };
        Insert: {
          activity_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by: string;
          estimated_price?: number | null;
          household_id: string;
          id?: string;
          is_settled?: boolean;
          name: string;
          project_id: string;
          quantity?: number;
          unit?: string;
          updated_at?: string;
        };
        Update: {
          activity_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          created_by?: string;
          estimated_price?: number | null;
          household_id?: string;
          id?: string;
          is_settled?: boolean;
          name?: string;
          project_id?: string;
          quantity?: number;
          unit?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_cost_lines_activity_id_project_id_household_id_fkey";
            columns: ["activity_id", "project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "trip_activities";
            referencedColumns: ["id", "project_id", "household_id"];
          },
          {
            foreignKeyName: "trip_cost_lines_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_cost_lines_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "trip_cost_lines_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_cost_lines_project_id_household_id_fkey";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "trip_details";
            referencedColumns: ["project_id", "household_id"];
          },
        ];
      };
      trip_cost_transactions: {
        Row: {
          cost_line_id: string;
          created_at: string;
          created_by: string;
          household_id: string;
          id: string;
          project_id: string;
          request_key: string | null;
          request_payload: Json | null;
          transaction_id: string;
          updated_at: string;
        };
        Insert: {
          cost_line_id: string;
          created_at?: string;
          created_by: string;
          household_id: string;
          id?: string;
          project_id: string;
          request_key?: string | null;
          request_payload?: Json | null;
          transaction_id: string;
          updated_at?: string;
        };
        Update: {
          cost_line_id?: string;
          created_at?: string;
          created_by?: string;
          household_id?: string;
          id?: string;
          project_id?: string;
          request_key?: string | null;
          request_payload?: Json | null;
          transaction_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_cost_transactions_cost_line_id_project_id_household_i_fkey";
            columns: ["cost_line_id", "project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "trip_cost_lines";
            referencedColumns: ["id", "project_id", "household_id"];
          },
          {
            foreignKeyName: "trip_cost_transactions_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "trip_cost_transactions_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_cost_transactions_transaction_id_household_id_fkey";
            columns: ["transaction_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "transactions";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
      trip_details: {
        Row: {
          created_at: string;
          created_by: string;
          destination: string;
          household_id: string;
          id: string;
          participants: string;
          project_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by: string;
          destination?: string;
          household_id: string;
          id?: string;
          participants?: string;
          project_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          destination?: string;
          household_id?: string;
          id?: string;
          participants?: string;
          project_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_details_created_by_household_id_fkey";
            columns: ["created_by", "household_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id", "household_id"];
          },
          {
            foreignKeyName: "trip_details_household_id_fkey";
            columns: ["household_id"];
            isOneToOne: false;
            referencedRelation: "households";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "trip_details_project_id_household_id_fkey";
            columns: ["project_id", "household_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "household_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      account_balance_on: {
        Args: { p_account_id: string; p_date: string };
        Returns: number;
      };
      account_balances: {
        Args: never;
        Returns: {
          account_id: string;
          balance: number;
        }[];
      };
      allocate_card_payment: {
        Args: { p_allocations: Json; p_card_payment_id: string };
        Returns: undefined;
      };
      analytics_snapshot: {
        Args: {
          p_from: string;
          p_module: Database["public"]["Enums"]["module_name"];
          p_to: string;
        };
        Returns: Json;
      };
      archive_shopping_group: {
        Args: { p_group_id: string };
        Returns: undefined;
      };
      assert_transactions_unfinanced: {
        Args: { p_ids: string[] };
        Returns: undefined;
      };
      assign_shopping_list_project: {
        Args: {
          p_confirm_financial_change?: boolean;
          p_list_id: string;
          p_project_id: string;
        };
        Returns: undefined;
      };
      budget_snapshot: {
        Args: {
          p_module?: Database["public"]["Enums"]["module_name"];
          p_month: string;
        };
        Returns: Json;
      };
      can_read_accounts: { Args: never; Returns: boolean };
      can_read_categories: { Args: never; Returns: boolean };
      can_read_payment_methods: { Args: never; Returns: boolean };
      card_installment_schedule: {
        Args: { p_after: string; p_card_id: string; p_until: string };
        Returns: {
          amount: number;
          card_id: string;
          close_date: string;
          due_date: string;
          installment: number;
          plan_id: string;
        }[];
      };
      card_installment_schedule_internal: {
        Args: { p_after: string; p_card_id: string; p_until: string };
        Returns: {
          amount: number;
          card_id: string;
          close_date: string;
          due_date: string;
          installment: number;
          plan_id: string;
        }[];
      };
      card_statement_settlement_snapshot: {
        Args: { p_statement_id: string };
        Returns: undefined;
      };
      card_statement_unpaid: {
        Args: { p_account_id: string; p_close: string; p_today: string };
        Returns: number;
      };
      card_unbilled_installments: {
        Args: { p_card_id: string; p_date: string };
        Returns: number;
      };
      close_shopping_list: {
        Args: {
          p_account_id: string;
          p_carry_unchecked?: boolean;
          p_category_id: string;
          p_list_id: string;
          p_payment_method_id?: string;
        };
        Returns: Json;
      };
      copy_previous_budgets: { Args: { p_month: string }; Returns: number };
      create_card_installment: {
        Args: {
          p_amount: number;
          p_card_id: string;
          p_category_id?: string;
          p_existing: boolean;
          p_first_close: string;
          p_id: string;
          p_installments: number;
          p_name: string;
          p_purchase_date: string;
        };
        Returns: string;
      };
      create_card_installment_with_progress: {
        Args: {
          p_amount: number;
          p_amount_mode: string;
          p_card_id: string;
          p_category_id?: string;
          p_existing: boolean;
          p_first_close: string;
          p_id: string;
          p_installments: number;
          p_name: string;
          p_paid_installments: number;
          p_purchase_date: string;
        };
        Returns: string;
      };
      create_trip_activity_item: {
        Args: {
          p_activity_id: string;
          p_estimated_price: number;
          p_name: string;
          p_quantity: number;
          p_unit: string;
        };
        Returns: string;
      };
      current_household_id: { Args: never; Returns: string };
      delete_transaction_with_dependencies: {
        Args: { p_transaction_id: string };
        Returns: undefined;
      };
      duplicate_shopping_list: { Args: { p_list_id: string }; Returns: string };
      ensure_trip_shopping_list: {
        Args: { p_project_id: string };
        Returns: string;
      };
      has_module_access: {
        Args: {
          requested_module: Database["public"]["Enums"]["module_name"];
          required_level: Database["public"]["Enums"]["permission_level"];
        };
        Returns: boolean;
      };
      is_admin: { Args: never; Returns: boolean };
      link_trip_cost_transaction: {
        Args: {
          p_line_id: string;
          p_settle?: boolean;
          p_transaction_id: string;
        };
        Returns: undefined;
      };
      link_trip_item: {
        Args: {
          p_activity_id: string;
          p_adjust_purchase?: boolean;
          p_item_id: string;
          p_quantity: number;
          p_unit: string;
        };
        Returns: undefined;
      };
      loan_create: {
        Args: {
          p_account_id?: string;
          p_amount: number;
          p_date: string;
          p_debtor: string;
          p_expected_payment_date?: string;
          p_notes?: string;
        };
        Returns: string;
      };
      loan_create_with_balance_effect: {
        Args: {
          p_account_id?: string;
          p_already_recorded?: boolean;
          p_amount: number;
          p_date: string;
          p_debtor: string;
          p_expected_payment_date?: string;
          p_notes?: string;
        };
        Returns: string;
      };
      loan_repay: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_date: string;
          p_loan_id: string;
        };
        Returns: string;
      };
      loan_snapshot: {
        Args: { p_module?: Database["public"]["Enums"]["module_name"] };
        Returns: Json;
      };
      loan_totals: {
        Args: { p_loan_id: string; p_today: string };
        Returns: {
          lent: number;
          recovered: number;
        }[];
      };
      loan_update: {
        Args: {
          p_account_id?: string;
          p_already_recorded?: boolean;
          p_amount: number;
          p_date: string;
          p_debtor: string;
          p_expected_payment_date?: string;
          p_loan_id: string;
          p_notes?: string;
        };
        Returns: undefined;
      };
      loan_update_source: {
        Args: {
          p_account_id: string;
          p_already_recorded: boolean;
          p_loan_id: string;
        };
        Returns: undefined;
      };
      loan_write_off: { Args: { p_loan_id: string }; Returns: undefined };
      next_occurrence_date: {
        Args: {
          p_anchor: string;
          p_current: string;
          p_frequency: Database["public"]["Enums"]["recurring_frequency"];
          p_interval: number;
        };
        Returns: string;
      };
      pay_credit_card: {
        Args: {
          p_card_id: string;
          p_date: string;
          p_id: string;
          p_sources: Json;
        };
        Returns: string;
      };
      pay_credit_card_and_settle: {
        Args: {
          p_card_id: string;
          p_date: string;
          p_id: string;
          p_sources: Json;
        };
        Returns: string;
      };
      pay_credit_card_with_allocations: {
        Args: {
          p_allocations?: Json;
          p_card_id: string;
          p_date: string;
          p_id: string;
          p_sources: Json;
        };
        Returns: string;
      };
      project_snapshot: { Args: never; Returns: Json };
      projection_inputs: { Args: { p_months?: number }; Returns: Json };
      projection_inputs_without_installments: {
        Args: { p_months?: number };
        Returns: Json;
      };
      rebuild_card_installment_allocations: {
        Args: { p_statement_id: string };
        Returns: undefined;
      };
      record_shopping_purchase: {
        Args: {
          p_account_id: string;
          p_category_id: string;
          p_date: string;
          p_expected_total?: number;
          p_group_id: string;
          p_item_ids: string[];
          p_list_id: string;
          p_payment_method_id: string;
          p_request_key: string;
        };
        Returns: Json;
      };
      record_trip_expense: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_category_id: string;
          p_date: string;
          p_line_id: string;
          p_method_id: string;
          p_request_key: string;
          p_settle?: boolean;
        };
        Returns: string;
      };
      refresh_shopping_list_state: {
        Args: { p_list_id: string };
        Returns: undefined;
      };
      remove_card_installment: { Args: { p_id: string }; Returns: undefined };
      remove_trip_activity: {
        Args: { p_activity_id: string };
        Returns: undefined;
      };
      reopen_shopping_list: { Args: { p_list_id: string }; Returns: undefined };
      repair_unpaid_card_installment_links: {
        Args: { p_card_id: string };
        Returns: undefined;
      };
      replace_card_payment: {
        Args: {
          p_card_id: string;
          p_date: string;
          p_id: string;
          p_payment_id: string;
          p_sources: Json;
        };
        Returns: string;
      };
      save_card_statement_with_installments: {
        Args: {
          p_bank_cash_due: number;
          p_card_id: string;
          p_closes_on: string;
          p_due_on: string;
          p_id: string;
          p_note?: string;
        };
        Returns: string;
      };
      save_trip: {
        Args: {
          p_budget: number;
          p_description: string;
          p_destination: string;
          p_end_date: string;
          p_name: string;
          p_participants: string;
          p_project_id: string;
          p_start_date: string;
          p_status: string;
        };
        Returns: string;
      };
      track_card_purchase: {
        Args: { p_transaction_id: string };
        Returns: string;
      };
      untrack_card_purchase: {
        Args: { p_track_id: string };
        Returns: undefined;
      };
      pay_tracked_purchase: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_date: string;
          p_id: string;
          p_track_id: string;
        };
        Returns: string;
      };
      redeem_goal_expense: {
        Args: { p_amount?: number; p_goal_id: string; p_transaction_id: string };
        Returns: string;
      };
      unredeem_goal_expense: {
        Args: { p_id: string };
        Returns: undefined;
      };
      ride_person_save: {
        Args: { p_archived?: boolean; p_id: string | null; p_name: string; p_rate: number };
        Returns: string;
      };
      ride_toggle: {
        Args: { p_date: string; p_person_id: string };
        Returns: boolean;
      };
      ride_pay: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_category_id: string;
          p_date: string;
          p_person_id: string;
        };
        Returns: string;
      };
      ride_payment_delete: {
        Args: { p_payment_id: string };
        Returns: undefined;
      };
      provision_restart: {
        Args: { p_goal_id: string; p_transaction_id: string }
        Returns: undefined
      }
      debt_create: {
        Args: {
          p_amount: number
          p_creditor: string
          p_date: string
          p_expected_payment_date?: string
          p_notes?: string
        }
        Returns: string
      }
      debt_pay: {
        Args: {
          p_account_id: string
          p_amount: number
          p_date: string
          p_loan_id: string
        }
        Returns: string
      }
      savings_goal_operation: {
        Args: {
          p_amount: number;
          p_counterparty_account_id?: string;
          p_date: string;
          p_goal_id: string;
          p_type: Database["public"]["Enums"]["transaction_type"];
        };
        Returns: string;
      };
      savings_snapshot: {
        Args: { p_module?: Database["public"]["Enums"]["module_name"] };
        Returns: Json;
      };
      set_shopping_item_resolution: {
        Args: { p_item_id: string; p_resolution: string };
        Returns: undefined;
      };
      settle_existing_card_payment: {
        Args: { p_id: string };
        Returns: undefined;
      };
      shopping_buy: {
        Args: {
          p_account_id: string;
          p_amount: number;
          p_category_id: string;
          p_create_inventory?: boolean;
          p_date?: string;
          p_item_id: string;
          p_payment_method_id?: string;
        };
        Returns: Json;
      };
      shopping_purchase_snapshot: {
        Args: { p_list_id: string };
        Returns: Json;
      };
      travel_transaction_source: {
        Args: { p_transaction_id: string };
        Returns: Json;
      };
      trip_snapshot: { Args: { p_project_id: string }; Returns: Json };
      upsert_card_statement: {
        Args: {
          p_bank_cash_due: number;
          p_card_id: string;
          p_closes_on: string;
          p_due_on: string;
          p_id: string;
          p_note?: string;
        };
        Returns: string;
      };
      validate_purchase_refs: {
        Args: {
          p_account: string;
          p_category: string;
          p_home: string;
          p_method: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      account_type:
        | "cash"
        | "checking"
        | "savings"
        | "credit_card"
        | "investment"
        | "other";
      app_role: "admin" | "member";
      category_type: "income" | "expense";
      module_name:
        | "dashboard"
        | "accounts"
        | "transactions"
        | "budgets"
        | "projections"
        | "reports"
        | "inventory"
        | "shopping"
        | "shopping_lists"
        | "projects"
        | "loans"
        | "savings"
        | "reminders";
      payment_method_type: "cash" | "debit" | "credit" | "transfer" | "other";
      permission_level: "none" | "view" | "edit";
      recurring_frequency: "weekly" | "biweekly" | "monthly" | "yearly" | "early_payday" | "semi_monthly";
      recurring_mode: "auto" | "confirm";
      transaction_status: "pending" | "posted";
      transaction_type:
        | "income"
        | "expense"
        | "transfer"
        | "loan_out"
        | "loan_repayment"
        | "goal_contribution"
        | "goal_withdrawal";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      account_type: [
        "cash",
        "checking",
        "savings",
        "credit_card",
        "investment",
        "other",
      ],
      app_role: ["admin", "member"],
      category_type: ["income", "expense"],
      module_name: [
        "dashboard",
        "accounts",
        "transactions",
        "budgets",
        "projections",
        "reports",
        "inventory",
        "shopping",
        "shopping_lists",
        "projects",
        "loans",
        "savings",
      ],
      payment_method_type: ["cash", "debit", "credit", "transfer", "other"],
      permission_level: ["none", "view", "edit"],
      recurring_frequency: ["weekly", "biweekly", "monthly", "yearly", "early_payday", "semi_monthly"],
      recurring_mode: ["auto", "confirm"],
      transaction_status: ["pending", "posted"],
      transaction_type: [
        "income",
        "expense",
        "transfer",
        "loan_out",
        "loan_repayment",
        "goal_contribution",
        "goal_withdrawal",
      ],
    },
  },
} as const;


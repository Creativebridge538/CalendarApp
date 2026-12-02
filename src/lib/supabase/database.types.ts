export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      areas: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          store_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          store_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "areas_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_profile_fields: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          label: string
          sort_order: number
          store_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          sort_order?: number
          store_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          sort_order?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_profile_fields_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      cast_stage_names: {
        Row: {
          cast_id: string
          created_at: string
          id: string
          name: string
          store_id: string
        }
        Insert: {
          cast_id: string
          created_at?: string
          id?: string
          name: string
          store_id: string
        }
        Update: {
          cast_id?: string
          created_at?: string
          id?: string
          name?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cast_stage_names_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cast_stage_names_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_item_templates: {
        Row: {
          created_at: string
          id: string
          include_in_sales: boolean
          is_active: boolean
          label: string
          sort_order: number
          store_id: string
          unit: string
        }
        Insert: {
          created_at?: string
          id?: string
          include_in_sales?: boolean
          is_active?: boolean
          label: string
          sort_order?: number
          store_id: string
          unit?: string
        }
        Update: {
          created_at?: string
          id?: string
          include_in_sales?: boolean
          is_active?: boolean
          label?: string
          sort_order?: number
          store_id?: string
          unit?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_item_templates_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          created_by: string | null
          id: string
          link: string | null
          push_sent_at: string | null
          read_at: string | null
          store_id: string | null
          title: string
          user_id: string
        }
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          push_sent_at?: string | null
          read_at?: string | null
          store_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          push_sent_at?: string | null
          read_at?: string | null
          store_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_notices: {
        Row: {
          bank_account_holder: string
          bank_account_number: string
          bank_branch: string
          bank_name: string
          base_reward: number
          bonus: number
          cast_id: string
          cast_name: string
          cast_real_name: string
          custom_items: Json
          deduction: number
          footer_text: string | null
          fx_visible: boolean
          header_text: string | null
          id: string
          issued_at: string
          issued_by: string | null
          item_config: Json
          logo_url: string | null
          manually_edited: boolean
          period_from: string
          period_to: string
          reward_rate: number
          sales_custom_items: Json
          sales_rows: Json
          sales_total: number
          store_id: string
          store_name: string
          total_reward: number
        }
        Insert: {
          bank_account_holder: string
          bank_account_number: string
          bank_branch: string
          bank_name: string
          base_reward: number
          bonus: number
          cast_id: string
          cast_name: string
          cast_real_name: string
          custom_items?: Json
          deduction: number
          footer_text?: string | null
          fx_visible?: boolean
          header_text?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          item_config?: Json
          logo_url?: string | null
          manually_edited?: boolean
          period_from: string
          period_to: string
          reward_rate: number
          sales_custom_items?: Json
          sales_rows: Json
          sales_total: number
          store_id: string
          store_name: string
          total_reward: number
        }
        Update: {
          bank_account_holder?: string
          bank_account_number?: string
          bank_branch?: string
          bank_name?: string
          base_reward?: number
          bonus?: number
          cast_id?: string
          cast_name?: string
          cast_real_name?: string
          custom_items?: Json
          deduction?: number
          footer_text?: string | null
          fx_visible?: boolean
          header_text?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          item_config?: Json
          logo_url?: string | null
          manually_edited?: boolean
          period_from?: string
          period_to?: string
          reward_rate?: number
          sales_custom_items?: Json
          sales_rows?: Json
          sales_total?: number
          store_id?: string
          store_name?: string
          total_reward?: number
        }
        Relationships: [
          {
            foreignKeyName: "payment_notices_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_notices_issued_by_fkey"
            columns: ["issued_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_notices_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      reward_calculations: {
        Row: {
          base_reward: number
          bonus: number
          calculated_at: string
          calculated_by: string | null
          cast_id: string
          deduction: number
          id: string
          is_finalized: boolean
          period_month: number
          period_year: number
          reward_rate: number
          sales_total: number
          store_id: string
          total_reward: number
        }
        Insert: {
          base_reward?: number
          bonus?: number
          calculated_at?: string
          calculated_by?: string | null
          cast_id: string
          deduction?: number
          id?: string
          is_finalized?: boolean
          period_month: number
          period_year: number
          reward_rate: number
          sales_total?: number
          store_id: string
          total_reward?: number
        }
        Update: {
          base_reward?: number
          bonus?: number
          calculated_at?: string
          calculated_by?: string | null
          cast_id?: string
          deduction?: number
          id?: string
          is_finalized?: boolean
          period_month?: number
          period_year?: number
          reward_rate?: number
          sales_total?: number
          store_id?: string
          total_reward?: number
        }
        Relationships: [
          {
            foreignKeyName: "reward_calculations_calculated_by_fkey"
            columns: ["calculated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_calculations_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reward_calculations_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          area_id: string | null
          capacity: number | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          notes: string | null
          store_id: string
        }
        Insert: {
          area_id?: string | null
          capacity?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          notes?: string | null
          store_id: string
        }
        Update: {
          area_id?: string | null
          capacity?: number | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          notes?: string | null
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rooms_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          amount: number
          bonus: number
          bulk_attempt_id: string | null
          cast_id: string
          created_at: string
          created_by: string | null
          custom_items: Json
          daily_payment_at: string | null
          date: string
          deduction: number
          fx_rate_snapshot: number | null
          id: string
          is_daily_payment: boolean
          notes: string | null
          platform: string
          rate_override: number | null
          raw_units: number | null
          reward_rate_override: number | null
          sales_amount: number | null
          shift_id: string | null
          store_id: string
          updated_at: string
          usd_amount: number | null
          worked_hours: number | null
        }
        Insert: {
          amount?: number
          bonus?: number
          bulk_attempt_id?: string | null
          cast_id: string
          created_at?: string
          created_by?: string | null
          custom_items?: Json
          daily_payment_at?: string | null
          date: string
          deduction?: number
          fx_rate_snapshot?: number | null
          id?: string
          is_daily_payment?: boolean
          notes?: string | null
          platform?: string
          rate_override?: number | null
          raw_units?: number | null
          reward_rate_override?: number | null
          sales_amount?: number | null
          shift_id?: string | null
          store_id: string
          updated_at?: string
          usd_amount?: number | null
          worked_hours?: number | null
        }
        Update: {
          amount?: number
          bonus?: number
          bulk_attempt_id?: string | null
          cast_id?: string
          created_at?: string
          created_by?: string | null
          custom_items?: Json
          daily_payment_at?: string | null
          date?: string
          deduction?: number
          fx_rate_snapshot?: number | null
          id?: string
          is_daily_payment?: boolean
          notes?: string | null
          platform?: string
          rate_override?: number | null
          raw_units?: number | null
          reward_rate_override?: number | null
          sales_amount?: number | null
          shift_id?: string | null
          store_id?: string
          updated_at?: string
          usd_amount?: number | null
          worked_hours?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_bulk_attempt_id_fkey"
            columns: ["bulk_attempt_id"]
            isOneToOne: false
            referencedRelation: "sales_bulk_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_bulk_attempts: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          payload_digest: string
          store_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id: string
          payload_digest: string
          store_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          payload_digest?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_bulk_attempts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_bulk_attempts_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_checklist_items: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          item_type: string
          label: string
          options: string[]
          sort_order: number
          store_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          item_type?: string
          label: string
          options?: string[]
          sort_order?: number
          store_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          item_type?: string
          label?: string
          options?: string[]
          sort_order?: number
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_checklist_items_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_modification_requests: {
        Row: {
          created_at: string
          id: string
          new_date: string | null
          new_end_time: string | null
          new_room_id: string | null
          new_start_time: string | null
          reason: string
          reject_reason: string | null
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          shift_id: string
          status: Database["public"]["Enums"]["request_status"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          new_date?: string | null
          new_end_time?: string | null
          new_room_id?: string | null
          new_start_time?: string | null
          reason: string
          reject_reason?: string | null
          requested_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift_id: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          new_date?: string | null
          new_end_time?: string | null
          new_room_id?: string | null
          new_start_time?: string | null
          reason?: string
          reject_reason?: string | null
          requested_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift_id?: string
          status?: Database["public"]["Enums"]["request_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shift_modification_requests_new_room_id_fkey"
            columns: ["new_room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_modification_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_modification_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shift_modification_requests_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          admin_note: string | null
          area_id: string | null
          cast_id: string
          checklist_answers: Json
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          date: string
          end_time: string
          id: string
          is_period_day: boolean
          notes: string | null
          room_id: string | null
          start_time: string
          status: Database["public"]["Enums"]["shift_status"]
          store_id: string
          updated_at: string
        }
        Insert: {
          admin_note?: string | null
          area_id?: string | null
          cast_id: string
          checklist_answers?: Json
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          date: string
          end_time: string
          id?: string
          is_period_day?: boolean
          notes?: string | null
          room_id?: string | null
          start_time: string
          status?: Database["public"]["Enums"]["shift_status"]
          store_id: string
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          area_id?: string | null
          cast_id?: string
          checklist_answers?: Json
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          date?: string
          end_time?: string
          id?: string
          is_period_day?: boolean
          notes?: string | null
          room_id?: string | null
          start_time?: string
          status?: Database["public"]["Enums"]["shift_status"]
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_google_drive_tokens: {
        Row: {
          connected_by: string | null
          created_at: string
          refresh_token: string
          root_folder_id: string | null
          store_id: string
          updated_at: string
        }
        Insert: {
          connected_by?: string | null
          created_at?: string
          refresh_token: string
          root_folder_id?: string | null
          store_id: string
          updated_at?: string
        }
        Update: {
          connected_by?: string | null
          created_at?: string
          refresh_token?: string
          root_folder_id?: string | null
          store_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_google_drive_tokens_connected_by_fkey"
            columns: ["connected_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_google_drive_tokens_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          area_label: string
          created_at: string
          deadline_day: number
          deadline_type: Database["public"]["Enums"]["deadline_type"]
          enabled_platforms: string[]
          id: string
          location_mode: string
          logo_url: string | null
          notice_footer_text: string | null
          notice_fx_visible: boolean
          notice_header_text: string | null
          notice_item_config: Json
          platform_settings: Json
          room_label: string
          store_id: string
          theme: string
          updated_at: string
          usd_jpy_adjustment: number
          usd_jpy_auto_fetch: boolean
          usd_jpy_rate: number | null
        }
        Insert: {
          area_label?: string
          created_at?: string
          deadline_day?: number
          deadline_type?: Database["public"]["Enums"]["deadline_type"]
          enabled_platforms?: string[]
          id?: string
          location_mode?: string
          logo_url?: string | null
          notice_footer_text?: string | null
          notice_fx_visible?: boolean
          notice_header_text?: string | null
          notice_item_config?: Json
          platform_settings?: Json
          room_label?: string
          store_id: string
          theme?: string
          updated_at?: string
          usd_jpy_adjustment?: number
          usd_jpy_auto_fetch?: boolean
          usd_jpy_rate?: number | null
        }
        Update: {
          area_label?: string
          created_at?: string
          deadline_day?: number
          deadline_type?: Database["public"]["Enums"]["deadline_type"]
          enabled_platforms?: string[]
          id?: string
          location_mode?: string
          logo_url?: string | null
          notice_footer_text?: string | null
          notice_fx_visible?: boolean
          notice_header_text?: string | null
          notice_item_config?: Json
          platform_settings?: Json
          room_label?: string
          store_id?: string
          theme?: string
          updated_at?: string
          usd_jpy_adjustment?: number
          usd_jpy_auto_fetch?: boolean
          usd_jpy_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "store_settings_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: true
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      store_signup_requests: {
        Row: {
          contact_email: string
          contact_name: string
          created_at: string
          created_store_id: string | null
          id: string
          message: string | null
          phone: string | null
          reject_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          store_name: string
        }
        Insert: {
          contact_email: string
          contact_name: string
          created_at?: string
          created_store_id?: string | null
          id?: string
          message?: string | null
          phone?: string | null
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          store_name: string
        }
        Update: {
          contact_email?: string
          contact_name?: string
          created_at?: string
          created_store_id?: string | null
          id?: string
          message?: string | null
          phone?: string | null
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          store_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_signup_requests_created_store_id_fkey"
            columns: ["created_store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_signup_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      stores: {
        Row: {
          contact_email: string | null
          contact_name: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          contact_email?: string | null
          contact_name?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          accent_font: string
          accent_skin: string
          bank_account_holder: string | null
          bank_account_number: string | null
          bank_branch: string | null
          bank_name: string | null
          birthdate: string | null
          calendar_token: string | null
          created_at: string
          daily_payment_reward_rate: number | null
          display_name: string | null
          email: string
          id: string
          is_active: boolean
          login_id: string
          monthly_goal: number | null
          notes: string | null
          period_end_date: string | null
          period_start_date: string | null
          phone: string | null
          photo_url: string | null
          platform_daily_payment_reward_rates: Json
          platform_reward_rates: Json
          profile_answers: Json
          real_name: string | null
          reward_rate: number
          role: Database["public"]["Enums"]["user_role"]
          show_birthdate: boolean
          store_id: string | null
          updated_at: string
        }
        Insert: {
          accent_font?: string
          accent_skin?: string
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          birthdate?: string | null
          calendar_token?: string | null
          created_at?: string
          daily_payment_reward_rate?: number | null
          display_name?: string | null
          email: string
          id: string
          is_active?: boolean
          login_id: string
          monthly_goal?: number | null
          notes?: string | null
          period_end_date?: string | null
          period_start_date?: string | null
          phone?: string | null
          photo_url?: string | null
          platform_daily_payment_reward_rates?: Json
          platform_reward_rates?: Json
          profile_answers?: Json
          real_name?: string | null
          reward_rate?: number
          role?: Database["public"]["Enums"]["user_role"]
          show_birthdate?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Update: {
          accent_font?: string
          accent_skin?: string
          bank_account_holder?: string | null
          bank_account_number?: string | null
          bank_branch?: string | null
          bank_name?: string | null
          birthdate?: string | null
          calendar_token?: string | null
          created_at?: string
          daily_payment_reward_rate?: number | null
          display_name?: string | null
          email?: string
          id?: string
          is_active?: boolean
          login_id?: string
          monthly_goal?: number | null
          notes?: string | null
          period_end_date?: string | null
          period_start_date?: string | null
          phone?: string | null
          photo_url?: string | null
          platform_daily_payment_reward_rates?: Json
          platform_reward_rates?: Json
          profile_answers?: Json
          real_name?: string | null
          reward_rate?: number
          role?: Database["public"]["Enums"]["user_role"]
          show_birthdate?: boolean
          store_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
      vacant_slot_applications: {
        Row: {
          cast_id: string
          created_at: string
          id: string
          requested_end_time: string | null
          requested_start_time: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          shift_id: string | null
          status: Database["public"]["Enums"]["request_status"]
          vacant_slot_id: string
        }
        Insert: {
          cast_id: string
          created_at?: string
          id?: string
          requested_end_time?: string | null
          requested_start_time?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          vacant_slot_id: string
        }
        Update: {
          cast_id?: string
          created_at?: string
          id?: string
          requested_end_time?: string | null
          requested_start_time?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          shift_id?: string | null
          status?: Database["public"]["Enums"]["request_status"]
          vacant_slot_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacant_slot_applications_cast_id_fkey"
            columns: ["cast_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slot_applications_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slot_applications_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slot_applications_vacant_slot_id_fkey"
            columns: ["vacant_slot_id"]
            isOneToOne: false
            referencedRelation: "vacant_slots"
            referencedColumns: ["id"]
          },
        ]
      }
      vacant_slots: {
        Row: {
          approved_count: number
          area_id: string | null
          capacity: number
          created_at: string
          created_by: string
          date: string
          end_time: string
          id: string
          is_published: boolean
          notes: string | null
          room_id: string | null
          start_time: string
          store_id: string
        }
        Insert: {
          approved_count?: number
          area_id?: string | null
          capacity?: number
          created_at?: string
          created_by: string
          date: string
          end_time: string
          id?: string
          is_published?: boolean
          notes?: string | null
          room_id?: string | null
          start_time: string
          store_id: string
        }
        Update: {
          approved_count?: number
          area_id?: string | null
          capacity?: number
          created_at?: string
          created_by?: string
          date?: string
          end_time?: string
          id?: string
          is_published?: boolean
          notes?: string | null
          room_id?: string | null
          start_time?: string
          store_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vacant_slots_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slots_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slots_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vacant_slots_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "stores"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_vacant_slot: {
        Args: {
          p_requested_end_time?: string
          p_requested_start_time?: string
          p_vacant_slot_id: string
        }
        Returns: Json
      }
      cancel_vacant_slot_application: {
        Args: { p_application_id: string }
        Returns: undefined
      }
      claim_pending_push_notifications: {
        Args: {
          p_max_batch?: number
          p_max_per_minute?: number
          p_pending_window_minutes?: number
          p_user_id: string
        }
        Returns: {
          body: string | null
          id: string
          link: string | null
          store_id: string
          title: string
          user_id: string
        }[]
      }
      create_shift_modification_request: {
        Args: {
          p_new_date?: string
          p_new_end_time?: string
          p_new_start_time?: string
          p_reason?: string
          p_shift_id: string
        }
        Returns: Database["public"]["Tables"]["shift_modification_requests"]["Row"]
      }
      create_vacant_slot: {
        Args: {
          p_area_id?: string
          p_capacity?: number
          p_date: string
          p_end_time: string
          p_notes?: string
          p_room_id?: string
          p_start_time: string
        }
        Returns: Json
      }
      delete_vacant_slot: { Args: { p_slot_id: string }; Returns: undefined }
      my_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      my_store_id: { Args: never; Returns: string }
      notify_vacant_slots: { Args: { p_force?: boolean }; Returns: Json }
      review_shift_modification_request: {
        Args: {
          p_action: string
          p_date?: string
          p_end_time?: string
          p_reject_reason?: string
          p_request_id: string
          p_start_time?: string
        }
        Returns: undefined
      }
      review_vacant_slot_application: {
        Args: {
          p_application_id: string
          p_next_status: Database["public"]["Enums"]["request_status"]
        }
        Returns: Json
      }
      send_shift_reminder: {
        Args: { p_cast_ids?: string[] }
        Returns: number
      }
      send_test_notification: {
        Args: { p_target_user_id?: string }
        Returns: number
      }
      set_vacant_slot_published: {
        Args: { p_published: boolean; p_slot_id: string }
        Returns: undefined
      }
      submit_bulk_sales: {
        Args: { p_attempt_id: string; p_payloads: Json; p_store_id: string }
        Returns: Database["public"]["Tables"]["sales"]["Row"][]
      }
      sync_vacant_slot_approved_count: {
        Args: { target_id: string }
        Returns: undefined
      }
      vacant_slot_format_date: { Args: { p_date: string }; Returns: string }
      vacant_slot_format_range: {
        Args: { p_anchor_start: string; p_end: string; p_start: string }
        Returns: string
      }
      vacant_slot_effective_date: {
        Args: {
          p_requested_start_time: string
          p_slot_date: string
          p_slot_start_time: string
        }
        Returns: string
      }
      vacant_slot_ends_at: {
        Args: { p_date: string; p_end_time: string; p_start_time: string }
        Returns: string
      }
    }
    Enums: {
      deadline_type: "monthly" | "weekly" | "none"
      request_status: "pending" | "approved" | "rejected"
      shift_status:
        | "draft"
        | "submitted"
        | "confirmed"
        | "rejected"
        | "modification_requested"
      user_role: "admin" | "cast" | "owner"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      deadline_type: ["monthly", "weekly", "none"],
      request_status: ["pending", "approved", "rejected"],
      shift_status: [
        "draft",
        "submitted",
        "confirmed",
        "rejected",
        "modification_requested",
      ],
      user_role: ["admin", "cast", "owner"],
    },
  },
} as const

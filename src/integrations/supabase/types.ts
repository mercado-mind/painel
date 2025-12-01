export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      action_logs: {
        Row: {
          action_details: Json | null
          action_type: string
          created_at: string
          id: string
          owner_id: string
          user_id: string
          user_name: string
        }
        Insert: {
          action_details?: Json | null
          action_type: string
          created_at?: string
          id?: string
          owner_id: string
          user_id: string
          user_name: string
        }
        Update: {
          action_details?: Json | null
          action_type?: string
          created_at?: string
          id?: string
          owner_id?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      item_pricing: {
        Row: {
          cost_price: number | null
          created_at: string
          final_price: number | null
          id: string
          item_id: string
          ml_fee: number | null
          owner_id: string
          profit: number | null
          profit_margin: number | null
          shipping_cost: number | null
          tax_amount: number | null
          updated_at: string
        }
        Insert: {
          cost_price?: number | null
          created_at?: string
          final_price?: number | null
          id?: string
          item_id: string
          ml_fee?: number | null
          owner_id: string
          profit?: number | null
          profit_margin?: number | null
          shipping_cost?: number | null
          tax_amount?: number | null
          updated_at?: string
        }
        Update: {
          cost_price?: number | null
          created_at?: string
          final_price?: number | null
          id?: string
          item_id?: string
          ml_fee?: number | null
          owner_id?: string
          profit?: number | null
          profit_margin?: number | null
          shipping_cost?: number | null
          tax_amount?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      item_pricing_pesquisa: {
        Row: {
          clickup_task_id: string
          created_at: string
          fees_data: Json | null
          id: string
          images: Json | null
          input_data: Json | null
          mlb: string | null
          mm_ref: string | null
          result_data: Json | null
          shipping_data: Json | null
          title: string | null
          url: string | null
        }
        Insert: {
          clickup_task_id: string
          created_at?: string
          fees_data?: Json | null
          id?: string
          images?: Json | null
          input_data?: Json | null
          mlb?: string | null
          mm_ref?: string | null
          result_data?: Json | null
          shipping_data?: Json | null
          title?: string | null
          url?: string | null
        }
        Update: {
          clickup_task_id?: string
          created_at?: string
          fees_data?: Json | null
          id?: string
          images?: Json | null
          input_data?: Json | null
          mlb?: string | null
          mm_ref?: string | null
          result_data?: Json | null
          shipping_data?: Json | null
          title?: string | null
          url?: string | null
        }
        Relationships: []
      }
      market_research: {
        Row: {
          clickup_task_id: string
          created_at: string
          id: string
          mm_ref: string | null
          query: string
          research_data: Json
          specialist_review: string | null
          timestamp: string
          updated_at: string
          url: string
        }
        Insert: {
          clickup_task_id: string
          created_at?: string
          id?: string
          mm_ref?: string | null
          query: string
          research_data: Json
          specialist_review?: string | null
          timestamp: string
          updated_at?: string
          url: string
        }
        Update: {
          clickup_task_id?: string
          created_at?: string
          id?: string
          mm_ref?: string | null
          query?: string
          research_data?: Json
          specialist_review?: string | null
          timestamp?: string
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      ml_tokens: {
        Row: {
          access_token: string
          anuncios: number | null
          client_name: string | null
          created_at: string
          data_conclusao: string | null
          data_inicio: string | null
          expires_at: string
          id: string
          list_id: string | null
          ml_user_data: Json | null
          ml_user_id: string
          owner_id: string
          pesquisa_mercado: number | null
          plano: string | null
          refresh_token: string
          reunioes: number | null
          tax_rate: number | null
          updated_at: string
        }
        Insert: {
          access_token: string
          anuncios?: number | null
          client_name?: string | null
          created_at?: string
          data_conclusao?: string | null
          data_inicio?: string | null
          expires_at: string
          id?: string
          list_id?: string | null
          ml_user_data?: Json | null
          ml_user_id: string
          owner_id: string
          pesquisa_mercado?: number | null
          plano?: string | null
          refresh_token: string
          reunioes?: number | null
          tax_rate?: number | null
          updated_at?: string
        }
        Update: {
          access_token?: string
          anuncios?: number | null
          client_name?: string | null
          created_at?: string
          data_conclusao?: string | null
          data_inicio?: string | null
          expires_at?: string
          id?: string
          list_id?: string | null
          ml_user_data?: Json | null
          ml_user_id?: string
          owner_id?: string
          pesquisa_mercado?: number | null
          plano?: string | null
          refresh_token?: string
          reunioes?: number | null
          tax_rate?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          linked_owner_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
          user_name: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          linked_owner_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
          user_name?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          linked_owner_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
          user_name?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      decrypt_token: {
        Args: { encrypted_token: string; encryption_key: string }
        Returns: string
      }
      encrypt_token: {
        Args: { encryption_key: string; token: string }
        Returns: string
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_linked_cliente: {
        Args: { _owner_id: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "funcionario" | "cliente"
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
  public: {
    Enums: {
      app_role: ["admin", "funcionario", "cliente"],
    },
  },
} as const

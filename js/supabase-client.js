import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Salin file ini menjadi supabase-client.js lalu isi URL & anon key milikmu
export const SUPABASE_URL = "https://oqbcqidjyvcgiwztiktp.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9xYmNxaWRqeXZjZ2l3enRpa3RwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcxNjQ3MTcsImV4cCI6MjExMjc0MDcxN30.R9Mu7O8OY45GwhL8VEwCGNpJkGeFgYTzJZHK-MDI3y8";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
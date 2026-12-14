import { supabase } from './supabase-client.js';

export async function wajibLogin() {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error || !session) {
    window.location.replace('../index.html');
    return null;
  }

  supabase.auth.onAuthStateChange((_event, nextSession) => {
    if (!nextSession) {
      window.location.replace('../index.html');
    }
  });

  return session.user;
}

export async function logoutUser() {
  await supabase.auth.signOut();
  window.location.replace('../index.html');
}
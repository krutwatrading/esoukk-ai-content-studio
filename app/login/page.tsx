import {redirect} from "next/navigation";
import {sendMagicLink,signUp} from "@/app/auth/actions";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import BrandLogo from "@/components/BrandLogo";
import PasswordSignInForm from "@/components/PasswordSignInForm";

export const dynamic="force-dynamic";
export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;message?:string;reason?:string}>}){
  const supabase=await createSupabaseServerClient();
  try {
    const {data:{user}}=await supabase.auth.getUser();
    if(user)redirect("/");
  } catch {
    // Keep the recovery page usable while a free database project wakes up.
  }
  const params=await searchParams;
  const sessionUnavailable=params.reason==="session_unavailable";
  return <main className="auth-page"><section className="auth-card"><div className="auth-brand"><BrandLogo className="auth-logo"/></div><div className="auth-copy"><span>PRIVATE MARKETING WORKSPACE</span><h1>Welcome to your<br/><em>AI creative team.</em></h1><p>Sign in to create, review and approve brand-safe campaigns from your Shopify catalogue.</p></div>{sessionUnavailable&&<div className="auth-alert error">The secure workspace could not reach its database. It may be waking from idle; wait one minute and refresh this page. Your saved login has not been rejected.</div>}{params.error&&<div className="auth-alert error">{params.error}</div>}{params.message&&<div className="auth-alert">{params.message}</div>}<div className="auth-forms"><PasswordSignInForm/><div className="auth-divider"><span>or</span></div><form action={sendMagicLink}><h2>Email link</h2><p>No password required. We will email a one-time sign-in link.</p><label>Email<input name="email" type="email" autoComplete="email" required/></label><button className="secondary-auth" type="submit">Send magic link</button></form><details><summary>Create a new account</summary><form action={signUp}><label>Full name<input name="fullName" autoComplete="name" required/></label><label>Email<input name="email" type="email" autoComplete="email" required/></label><label>Password<input name="password" type="password" minLength={8} autoComplete="new-password" required/></label><button type="submit">Create account</button></form></details></div></section></main>;
}

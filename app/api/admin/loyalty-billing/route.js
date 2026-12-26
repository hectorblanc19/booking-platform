import { createClient } from "@supabase/supabase-js";

import {
  createBillingHandler,
  createBillingStore
} from "@/lib/loyalty-billing-api.server.mjs";

import {
  createHandler
} from "@/lib/loyalty-admin-bridge.server.mjs";

export const runtime = "nodejs";

async function authenticate(token) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) return {status:503};

  const db = createClient(url,key,{
    auth:{
      persistSession:false,
      autoRefreshToken:false,
      detectSessionInUrl:false
    }
  });

  const {data:{user},error} = await db.auth.getUser(token);

  if (error || !user) return {status:401};

  const result = await db.from("admins")
    .select("user_id")
    .eq("user_id",user.id)
    .maybeSingle();

  if (result.error) return {status:503};
  if (!result.data) return {status:403};

  return {status:200,actorId:user.id,db};
}

async function listBusinesses(auth,token) {
  const bridge = createHandler({
    authenticate:async supplied=>supplied===token
      ?{status:200,actorId:auth.actorId}
      :{status:401}
  });

  const response = await bridge(new Request(
    "https://www.flowpaydr.com/api/admin/loyalty",
    {
      method:"POST",
      headers:{
        "Content-Type":"application/json",
        Authorization:"Bearer "+token
      },
      body:JSON.stringify({action:"list"})
    }
  ));

  if (!response.ok)
    throw Error("Loyalty business list unavailable");

  const data=await response.json();

  return data.businesses;
}

export const POST = createBillingHandler({
  authenticate,
  listBusinesses,
  getStore:auth=>createBillingStore(auth.db)
});

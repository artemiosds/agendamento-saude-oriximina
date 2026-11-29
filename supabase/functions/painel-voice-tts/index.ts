import { createPainelVoiceHandler } from "./handler.ts";
Deno.serve(createPainelVoiceHandler({ env:(name)=>Deno.env.get(name),fetcher:fetch }));

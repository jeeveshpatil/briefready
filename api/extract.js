// Vercel Function for /api/extract. Same handler, checks and key handling as /api/analyze.
import { forward } from "./analyze.js";

export const maxDuration = 60;
const run = (request) => forward(request, "/extract");
export const POST = run;
export const OPTIONS = run;
export const GET = run;

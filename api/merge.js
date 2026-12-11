// Vercel Function for /api/merge. Same handler, checks and key handling as /api/analyze.
import { forward } from "./analyze.js";

export const maxDuration = 60;
const run = (request) => forward(request, "/merge");
export const POST = run;
export const OPTIONS = run;
export const GET = run;

/** What a failed check says to a visitor: what happened, and what to do about it. */
export interface FailureBody { code?: string; error?: string; failure?: { kind?: string; upstreamStatus?: number | null; stage?: string | null }; retryAfterSeconds?: number }
export interface FailureCopy { title: string; next: string }

export function failureCopy(body: FailureBody, status: number, domain = "that site"): FailureCopy {
  const kind = body.failure?.kind, upstream = body.failure?.upstreamStatus;
  if (status === 429) return { title: "Too many checks at once", next: "Wait for the timer to finish, then try again." };
  if (kind === "asked_to_stay_out") return { title: `${domain} asks our crawler to stay out`, next: "Its robots.txt has a rule for LLMScoreBot, and we follow it. If this is your site, remove that rule to run a check." };
  if (status === 400 || kind === "unsafe") return { title: "That isn't a public web address", next: "Enter an address like yourdomain.com." };
  if (kind === "transport" && body.failure?.stage === "dns") return { title: `We couldn't find ${domain}`, next: "Check the spelling, then try again." };
  if (upstream === 401 || upstream === 403 || upstream === 429) return { title: `${domain} refused our crawler`, next: "It may block automated visits. If this is your site, your server log shows whether it turns real AI crawlers away too. Check it under Real visits." };
  if (upstream === 404 || upstream === 410) return { title: `${domain} has no homepage at that address`, next: "Try the address with or without “www”." };
  if (upstream && upstream >= 500) return { title: `${domain} answered with an error (${upstream})`, next: "The problem is on that site. Try again when it's back." };
  if (kind === "timeout") return { title: `${domain} took too long to answer`, next: "Try again in a few minutes. AI crawlers give up on slow sites too." };
  if (kind === "redirect_limit") return { title: `${domain} redirects too many times`, next: "Try the final address you see in your browser." };
  if (kind === "empty_body") return { title: `${domain} sent back an empty page`, next: "Check the homepage loads, then try again." };
  if (kind === "response_too_large") return { title: `The ${domain} homepage is too large to read`, next: "We read up to 2 MB. AI crawlers have limits like this too." };
  if (kind === "transport") return { title: `We couldn't connect to ${domain}`, next: "Check the site opens in your browser and its security certificate is valid." };
  return { title: "The check didn't finish", next: "This is a fault on our side. Try again in a few minutes." };
}

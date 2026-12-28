/** The file that runs the check on GitHub. Addresses reach the shell as environment values, never as part of the script. */
export const WORKFLOW_PATH = ".github/workflows/ai-search.yml";
/** Only a plain host name goes into the file. */
export function hostIn(address: string): string {
  const host = address.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/)[0];
  return /^(?=.{4,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) ? host : "yourdomain.com";
}
const RUN = (fields: string) => `        run: |
          code=$(curl -sS --max-time 150 -o result.txt -w '%{http_code}' https://llmscore.io/api/release-check \\
            -H 'Accept: text/plain' --data-urlencode "live=$LIVE" ${fields}) || code=000
          case "$code" in
            200) cat result.txt | tee -a "$GITHUB_STEP_SUMMARY" ;;
            422) cat result.txt | tee -a "$GITHUB_STEP_SUMMARY"; exit 1 ;;
            *) echo "::warning::LLMScore couldn't run ($code), so this release wasn't checked." ;;
          esac
`;
/** Runs when the host tells GitHub that a preview is ready, as Vercel and Cloudflare Pages do. */
export const previewWorkflow = (address: string) => `name: AI search check
on: deployment_status
permissions: {}
jobs:
  llmscore:
    if: github.event.deployment_status.state == 'success' && !startsWith(github.event.deployment.environment, 'production')
    runs-on: ubuntu-latest
    steps:
      - name: Would this hide the site from AI search?
        env:
          LIVE: https://${hostIn(address)}
          PREVIEW: \${{ github.event.deployment_status.environment_url }}
${RUN(`--data-urlencode "preview=$PREVIEW"`)}`;
export const robotsWorkflow = (address: string) => `name: AI search check
on: pull_request
permissions:
  contents: read
jobs:
  llmscore:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Would this robots.txt shut out AI search?
        env:
          LIVE: https://${hostIn(address)}
          ROBOTS: public/robots.txt
${RUN(`--data-urlencode "robots@$ROBOTS"`)}`;

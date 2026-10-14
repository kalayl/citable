"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";

interface Project { id: string; config: any; createdAt: string }
interface Run { id: string; status: string; result: any; createdAt: string }

export default function VisibilityPage() {
  const { data: session } = useSession();
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<string | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(false);
  const [domain, setDomain] = useState("");
  const [competitors, setCompetitors] = useState("");
  const [prompts, setPrompts] = useState("");

  useEffect(() => {
    if (session) loadProjects();
  }, [session]);

  async function loadProjects() {
    const res = await fetch("/api/visibility/projects");
    if (res.ok) setProjects(await res.json());
  }

  async function createProject() {
    setLoading(true);
    const promptList = prompts.split("\n").filter(Boolean).map((text, i) => ({ id: `p${i}`, text }));
    const res = await fetch("/api/visibility/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        domain,
        competitors: competitors.split(",").map((c) => c.trim()).filter(Boolean),
        prompts: promptList,
        repeats: 1,
      }),
    });
    if (res.ok) {
      await loadProjects();
      setDomain(""); setCompetitors(""); setPrompts("");
    }
    setLoading(false);
  }

  async function loadRuns(projectId: string) {
    setSelectedProject(projectId);
    const res = await fetch(`/api/visibility/projects/${projectId}/runs`);
    if (res.ok) setRuns(await res.json());
  }

  async function startRun(projectId: string) {
    setLoading(true);
    const key = crypto.randomUUID();
    await fetch(`/api/visibility/projects/${projectId}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idempotencyKey: key }),
    });
    await loadRuns(projectId);
    setLoading(false);
  }

  if (!session) {
    return <main className="max-w-2xl mx-auto px-4 py-12"><p>Sign in to use visibility projects.</p></main>;
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold mb-6">Visibility Projects</h1>

      <div className="mb-8 p-4 border rounded-lg space-y-3">
        <h2 className="font-semibold">New Project</h2>
        <input className="w-full p-2 border rounded" placeholder="yourdomain.com" value={domain} onChange={(e) => setDomain(e.target.value)} />
        <input className="w-full p-2 border rounded" placeholder="competitor1.com, competitor2.com" value={competitors} onChange={(e) => setCompetitors(e.target.value)} />
        <textarea className="w-full p-2 border rounded h-32" placeholder={"One prompt per line:\nWhat is the best tool for X?\nWho makes the best Y?"} value={prompts} onChange={(e) => setPrompts(e.target.value)} />
        <button className="px-4 py-2 bg-black text-white rounded" onClick={createProject} disabled={loading || !domain || !prompts}>Create Project</button>
      </div>

      <div className="space-y-4">
        {projects.map((p) => (
          <div key={p.id} className="p-4 border rounded-lg">
            <div className="flex justify-between items-center">
              <div>
                <strong>{p.config.domain}</strong>
                <span className="text-sm text-neutral-500 ml-2">{p.config.competitors?.length || 0} competitors, {p.config.prompts?.length || 0} prompts</span>
              </div>
              <div className="space-x-2">
                <button className="text-sm underline" onClick={() => loadRuns(p.id)}>View Runs</button>
                <button className="text-sm underline" onClick={() => startRun(p.id)} disabled={loading}>Start Run</button>
              </div>
            </div>
            {selectedProject === p.id && (
              <div className="mt-4 space-y-2">
                {runs.map((r) => (
                  <div key={r.id} className="p-2 bg-neutral-50 rounded text-sm">
                    <span className="font-mono">{r.status}</span>
                    <span className="text-neutral-500 ml-2">{new Date(r.createdAt).toLocaleString()}</span>
                    {r.result?.shareOfVoice && (
                      <div className="mt-1">
                        {r.result.shareOfVoice.map((s: any) => (
                          <span key={s.domain} className="mr-3 text-xs">
                            {s.domain}: {s.mentions}/{s.denominator}
                          </span>
                        ))}
                      </div>
                    )}
                    {r.result?.error && <div className="text-red-600 text-xs">{r.result.error}</div>}
                  </div>
                ))}
                {runs.length === 0 && <p className="text-sm text-neutral-500">No runs yet.</p>}
              </div>
            )}
          </div>
        ))}
        {projects.length === 0 && <p className="text-neutral-500">No projects yet. Create one above.</p>}
      </div>

      <div className="mt-8 p-4 bg-neutral-100 rounded-lg text-sm text-neutral-600">
        <strong>How it works:</strong> Visibility projects send your prompts to the configured AI provider API
        and check whether your domain and competitors are mentioned in the answers. This measures
        model API answers, not ChatGPT&apos;s consumer UI or Google AI Overviews. Results are a point-in-time
        snapshot. Daily request budgets are enforced.
      </div>
    </main>
  );
}

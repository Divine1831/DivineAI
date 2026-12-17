"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, ImageIcon, Loader2, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, EmptyState, IconButton, Modal, Select, Textarea } from "@/components/ui";
import { useSession } from "@/hooks/useSession";
import { useToast } from "@/components/toast";
import { formatRelativeTime } from "@/lib/utils";

interface ImageRow {
  id: string;
  prompt: string;
  revisedPrompt: string | null;
  provider: string;
  modelId: string;
  size: string | null;
  bytes: number;
  createdAt: string;
  url: string;
}

const SIZES = [
  { id: "1024x1024", label: "Square · 1024×1024" },
  { id: "1536x1024", label: "Landscape · 1536×1024" },
  { id: "1024x1536", label: "Portrait · 1024×1536" },
];

const IDEAS = [
  "Isometric illustration of a calm AI workspace, deep navy background, indigo and cyan light, no text",
  "Product concept render: a matte charcoal smart speaker with a soft light ring, studio lighting",
  "Editorial illustration of a researcher comparing sources, flat vector, limited palette",
];

export default function ImagesPage() {
  const toast = useToast();
  const { user } = useSession();
  const [images, setImages] = useState<ImageRow[]>([]);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState("1024x1024");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ImageRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/images");
      const data = (await response.json()) as { images?: ImageRow[]; enabled?: boolean };
      setImages(data.images ?? []);
      setEnabled(data.enabled ?? false);
    } catch {
      toast.error("Could not load your images");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const generate = async () => {
    if (!prompt.trim()) {
      toast.info("Describe the image you want first");
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const response = await fetch("/api/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), size }),
      });
      const data = (await response.json()) as { ok: boolean; error?: string; image?: ImageRow };
      if (!response.ok || !data.image) throw new Error(data.error ?? "Image generation failed.");
      setImages((current) => [data.image as ImageRow, ...current]);
      setPrompt("");
      toast.success("Image generated", `${data.image.modelId} via ${data.image.provider}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Image generation failed.";
      setError(message);
      toast.error("Image generation failed", message);
    } finally {
      setGenerating(false);
    }
  };

  const remove = async (image: ImageRow) => {
    try {
      const response = await fetch(`/api/images/${image.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Delete failed.");
      setImages((current) => current.filter((item) => item.id !== image.id));
      toast.success("Image deleted");
    } catch (err) {
      toast.error("Could not delete image", err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">Image Studio</h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
            Generate artwork, illustrations and product concepts with the image provider configured on this server. Generated images are stored
            privately against your account — placeholders are never presented as AI output.
          </p>
        </header>

        {!enabled ? (
          <Card className="mb-6 flex items-start gap-3 border-warning/35 bg-warning/6 p-4">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-warning">Image generation is not configured on this server</p>
              <p className="mt-1 text-muted">
                Set <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[11px]">IMAGE_PROVIDER</code> (openai or gemini) and{" "}
                <code className="rounded bg-surface-3 px-1 py-0.5 font-mono text-[11px]">IMAGE_PROVIDER_API_KEY</code>, or provide OPENAI_API_KEY /
                GEMINI_API_KEY. Until then this studio stays disabled rather than returning fake images.
              </p>
            </div>
          </Card>
        ) : null}

        <Card className="mb-6 p-4">
          <label className="block text-xs font-medium text-muted" htmlFor="image-prompt">
            Prompt
          </label>
          <Textarea
            id="image-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Describe subject, style, lighting, composition and what to avoid…"
            className="mt-1.5"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Select value={size} onChange={(event) => setSize(event.target.value)} className="h-9 w-auto min-w-52 text-[13px]" aria-label="Image size">
              {SIZES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </Select>
            <Button onClick={() => void generate()} loading={generating} disabled={!enabled} icon={<Sparkles className="size-4" />}>
              Generate image
            </Button>
            {user ? (
              <span className="text-[11px] text-faint">
                {Math.max(0, user.quota.imageLimitPerDay - user.quota.imagesUsedToday)} of {user.quota.imageLimitPerDay} daily generations left
              </span>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {IDEAS.map((idea) => (
              <button
                key={idea}
                type="button"
                onClick={() => setPrompt(idea)}
                className="rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-[11px] text-muted transition hover:border-primary/50 hover:text-text"
              >
                {idea.slice(0, 46)}…
              </button>
            ))}
          </div>
          {error ? (
            <p className="mt-3 rounded-lg border border-danger/35 bg-danger/8 p-2.5 text-xs leading-relaxed text-danger" role="alert">
              {error}
            </p>
          ) : null}
        </Card>

        {generating ? (
          <Card className="mb-6 flex items-center gap-3 p-4 text-sm text-muted">
            <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
            Contacting the image provider — this can take 10–40 seconds. You can safely navigate away; the image is saved to your library when it
            completes.
          </Card>
        ) : null}

        {loading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="skeleton aspect-square rounded-2xl" />
            ))}
          </div>
        ) : images.length === 0 ? (
          <EmptyState
            icon={<ImageIcon className="size-5" />}
            title="No generated images yet"
            description="Describe what you want to see and DIVINE AI will generate it with the configured provider."
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {images.map((image) => (
              <li key={image.id}>
                <Card className="group overflow-hidden">
                  <button type="button" onClick={() => setViewer(image)} className="block aspect-square w-full overflow-hidden bg-surface-2" aria-label={`Open ${image.prompt}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={image.url} alt={image.prompt} loading="lazy" className="size-full object-cover transition duration-300 group-hover:scale-[1.02]" />
                  </button>
                  <div className="space-y-2 p-3">
                    <p className="line-clamp-2 text-xs leading-relaxed text-muted">{image.prompt}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[10px] text-faint">
                        <Badge tone="neutral">{image.provider}</Badge>
                        {formatRelativeTime(image.createdAt)}
                      </span>
                      <span className="flex items-center gap-1">
                        <IconButton label="Download image" onClick={() => window.open(image.url, "_blank")}>
                          <Download className="size-3.5" />
                        </IconButton>
                        <IconButton label="Delete image" onClick={() => void remove(image)} className="hover:text-danger">
                          <Trash2 className="size-3.5" />
                        </IconButton>
                      </span>
                    </div>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={Boolean(viewer)} onClose={() => setViewer(null)} title="Generated image" size="lg">
        {viewer ? (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={viewer.url} alt={viewer.prompt} className="w-full rounded-xl border border-border" />
            <div className="space-y-1 text-xs text-muted">
              <p>
                <span className="font-medium text-text">Prompt:</span> {viewer.prompt}
              </p>
              {viewer.revisedPrompt ? (
                <p>
                  <span className="font-medium text-text">Provider prompt:</span> {viewer.revisedPrompt}
                </p>
              ) : null}
              <p>
                <span className="font-medium text-text">Model:</span> {viewer.modelId} · {viewer.provider} · {viewer.size}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json({limit:"2mb"}));

const PORT = process.env.PORT || 4100;
const API = "https://api.magichour.ai";
const KEY = process.env.MAGIC_HOUR_API_KEY;

async function mh(path, options={}) {
  const r = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${KEY}`,
      ...(options.body ? {"Content-Type":"application/json"} : {}),
      ...(options.headers || {})
    }
  });
  const body = await r.json().catch(()=>({}));
  if (!r.ok) throw new Error(body.message || body.error?.message || `Magic Hour returned HTTP ${r.status}`);
  return body;
}

app.get("/health", (_req,res)=>res.json({ok:true,provider:"Magic Hour",mode:"free-tier test configuration"}));

app.get("/api/credits", async (_req,res)=>{
  if (!KEY) return res.status(503).json({error:"Add MAGIC_HOUR_API_KEY to server/.env first."});
  try {
    const data = await mh("/v1/account");
    res.json(data);
  } catch(e) { res.status(502).json({error:e.message}); }
});

app.post("/api/generate", async (req,res)=>{
  if (!KEY) return res.status(503).json({error:"Magic Hour API key is not configured."});
  try {
    const {mode="text", prompt, aspectRatio="9:16", duration=5, imageUrl} = req.body || {};
    if (!prompt?.trim()) return res.status(400).json({error:"Please enter a video prompt."});
    const seconds = Number(duration);
    if (!Number.isFinite(seconds) || seconds < 3 || seconds > 10)
      return res.status(400).json({error:"For the free plan, use a supported duration of 3–10 seconds."});

    const idempotencyKey = randomUUID();
    let path, payload;
    if (mode === "image") {
      if (!imageUrl || !/^https:\/\/.+/i.test(imageUrl))
        return res.status(400).json({error:"For image-to-video, enter a publicly accessible HTTPS image URL. Local phone files are not uploaded by this starter."});
      path = "/v1/image-to-video";
      payload = {
        name: "AI Movie Maker image video",
        model: "ltx-2.5",
        resolution: "480p",
        end_seconds: seconds,
        audio: false,
        assets: {image_file_path:imageUrl},
        style: {prompt:prompt.trim()}
      };
    } else {
      path = "/v1/text-to-video";
      payload = {
        name: "AI Movie Maker text video",
        model: "ltx-2.5",
        resolution: "480p",
        aspect_ratio: aspectRatio,
        end_seconds: seconds,
        audio: false,
        style: {prompt:prompt.trim()}
      };
    }
    const data = await mh(path, {
      method:"POST",
      headers:{"Idempotency-Key":idempotencyKey},
      body:JSON.stringify(payload)
    });
    res.json({
      id:data.id || data.project?.id,
      status:data.status || "queued",
      provider:"Magic Hour",
      model:"ltx-2.5",
      resolution:"480p",
      duration:seconds,
      message:"Generation submitted. Check status to retrieve the finished video."
    });
  } catch(e) {
    res.status(502).json({error:e.message});
  }
});

app.get("/api/jobs/:id", async (req,res)=>{
  if (!KEY) return res.status(503).json({error:"Magic Hour API key is not configured."});
  try {
    const data = await mh(`/v1/video-projects/${encodeURIComponent(req.params.id)}`);
    res.json({
      id:data.id,
      status:data.status,
      enabled:data.enabled,
      downloads:data.downloads || [],
      videoUrl:data.downloads?.[0]?.url || null,
      error:data.error || null,
      creditsCharged:data.credits_charged ?? null
    });
  } catch(e) { res.status(502).json({error:e.message}); }
});

app.listen(PORT,()=>console.log(`AI Movie Maker API listening on ${PORT}`));

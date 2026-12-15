import { NextRequest, NextResponse } from "next/server";
import { getOpenAIClient } from "@/lib/openai-server";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio") as File | null;

    if (!audioFile) {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }

    const openai = getOpenAIClient();
    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: "whisper-1",
      language: "fa",
    });

    return NextResponse.json({ text: transcription.text });
  } catch (e) {
    console.error("Whisper API error:", e);
    return NextResponse.json({ error: "Transcription failed" }, { status: 500 });
  }
}

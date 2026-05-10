const startButton = document.getElementById("startButton");
const stopButton = document.getElementById("stopButton");
const targetLanguage = document.getElementById("targetLanguage");
const statusBadge = document.getElementById("status");
const sourceTranscript = document.getElementById("sourceTranscript");
const outputTranscript = document.getElementById("outputTranscript");
const eventsLog = document.getElementById("events");
const translatedAudio = document.getElementById("translatedAudio");

let peerConnection;
let transcriptionPeerConnection;
let sourceStream;
let eventChannel;
let transcriptionEventChannel;
let transcriptionTrack;

function setStatus(label, state) {
  statusBadge.textContent = label;
  statusBadge.className = `status ${state}`;
}

function log(message) {
  const timestamp = new Date().toLocaleTimeString();
  eventsLog.textContent = `${timestamp}  ${message}\n${eventsLog.textContent}`.slice(
    0,
    3000,
  );
}

function appendText(element, delta) {
  element.textContent += delta;
  element.scrollTop = element.scrollHeight;
}

function transcriptText(event) {
  return event.delta ?? event.transcript ?? event.text ?? "";
}

function isTranscriptEvent(event, directions) {
  const type = String(event.type ?? "").toLowerCase();
  return (
    directions.some((direction) => type.includes(direction)) &&
    (type.includes("transcript") || type.includes("transcription"))
  );
}

function appendFinalTranscript(element, transcript) {
  const trimmedTranscript = transcript.trim();
  if (!trimmedTranscript) {
    return;
  }

  const currentText = element.textContent.trim();
  if (currentText.endsWith(trimmedTranscript)) {
    return;
  }

  appendText(element, `${currentText ? "\n" : ""}${trimmedTranscript}`);
}

function handleEvent(event) {
  const text = transcriptText(event);
  const isDelta = String(event.type ?? "").endsWith(".delta");

  if (String(event.type ?? "").endsWith(".failed")) {
    log(event.error?.message ?? `${event.type} failed`);
  }

  if (isTranscriptEvent(event, ["input", "source"])) {
    if (isDelta) {
      appendText(sourceTranscript, text);
    } else {
      appendFinalTranscript(sourceTranscript, text);
    }
  }

  if (isTranscriptEvent(event, ["output", "translation"])) {
    if (isDelta) {
      appendText(outputTranscript, text);
    } else {
      appendFinalTranscript(outputTranscript, text);
    }
  }

  if (event.type === "error") {
    log(event.error?.message ?? "OpenAI realtime error");
  }
}

async function startSourceTranscription(stream) {
  transcriptionPeerConnection = new RTCPeerConnection();
  transcriptionTrack = stream.getAudioTracks()[0].clone();
  transcriptionPeerConnection.addTrack(
    transcriptionTrack,
    new MediaStream([transcriptionTrack]),
  );

  transcriptionPeerConnection.onconnectionstatechange = () => {
    log(`Transcription connection: ${transcriptionPeerConnection.connectionState}`);
  };

  transcriptionEventChannel =
    transcriptionPeerConnection.createDataChannel("oai-events");
  transcriptionEventChannel.onopen = () => log("Source transcript channel opened");
  transcriptionEventChannel.onmessage = ({ data }) => handleEvent(JSON.parse(data));

  const offer = await transcriptionPeerConnection.createOffer();
  await transcriptionPeerConnection.setLocalDescription(offer);

  const sdpResponse = await fetch("/transcription-call", {
    method: "POST",
    headers: {
      "Content-Type": "application/sdp",
    },
    body: offer.sdp,
  });

  if (!sdpResponse.ok) {
    throw new Error(await sdpResponse.text());
  }

  await transcriptionPeerConnection.setRemoteDescription({
    type: "answer",
    sdp: await sdpResponse.text(),
  });
}

async function startTranslation() {
  startButton.disabled = true;
  targetLanguage.disabled = true;
  sourceTranscript.textContent = "";
  outputTranscript.textContent = "";
  eventsLog.textContent = "";
  setStatus("Connecting", "connecting");

  try {
    const sessionResponse = await fetch("/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetLanguage: targetLanguage.value }),
    });

    const session = await sessionResponse.json();
    if (!sessionResponse.ok) {
      throw new Error(session.error ?? "Failed to create client secret");
    }

    sourceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    await startSourceTranscription(sourceStream);

    peerConnection = new RTCPeerConnection();

    peerConnection.addTrack(sourceStream.getAudioTracks()[0], sourceStream);

    peerConnection.ontrack = ({ streams }) => {
      translatedAudio.srcObject = streams[0];
    };

    peerConnection.onconnectionstatechange = () => {
      log(`Peer connection: ${peerConnection.connectionState}`);
      if (peerConnection.connectionState === "connected") {
        setStatus("Live", "live");
      }
    };

    eventChannel = peerConnection.createDataChannel("oai-events");
    eventChannel.onopen = () => log("Event channel opened");
    eventChannel.onmessage = ({ data }) => handleEvent(JSON.parse(data));

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);

    const sdpResponse = await fetch(
      "https://api.openai.com/v1/realtime/translations/calls",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.value}`,
          "Content-Type": "application/sdp",
        },
        body: offer.sdp,
      },
    );

    if (!sdpResponse.ok) {
      throw new Error(await sdpResponse.text());
    }

    await peerConnection.setRemoteDescription({
      type: "answer",
      sdp: await sdpResponse.text(),
    });

    stopButton.disabled = false;
    log("Translation started");
  } catch (error) {
    stopTranslation();
    setStatus("Error", "error");
    log(error instanceof Error ? error.message : String(error));
  }
}

function stopTranslation() {
  transcriptionEventChannel?.close();
  eventChannel?.close();
  transcriptionPeerConnection?.close();
  peerConnection?.close();
  transcriptionTrack?.stop();
  sourceStream?.getTracks().forEach((track) => track.stop());

  transcriptionEventChannel = undefined;
  eventChannel = undefined;
  transcriptionPeerConnection = undefined;
  peerConnection = undefined;
  transcriptionTrack = undefined;
  sourceStream = undefined;
  translatedAudio.srcObject = null;

  startButton.disabled = false;
  stopButton.disabled = true;
  targetLanguage.disabled = false;

  if (!statusBadge.classList.contains("error")) {
    setStatus("Idle", "idle");
  }
}

startButton.addEventListener("click", startTranslation);
stopButton.addEventListener("click", stopTranslation);

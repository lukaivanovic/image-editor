import "./App.css";
import {
  AssetRecordType,
  createShapeId,
  Editor,
  type TLShapeId,
  Tldraw,
  useEditor,
} from "tldraw";
import "tldraw/tldraw.css";
import { useEffect, useState } from "react";
import { fal } from "@fal-ai/client";

function InsideContext() {
  const [stylePrompt, setStylePrompt] = useState("");
  const [contentPrompt, setContentPrompt] = useState("");
  const [frameImages, setFrameImages] = useState<Map<string, string>>(
    new Map()
  );

  useEffect(() => {
    fal.config({
      credentials: import.meta.env.VITE_FAL_KEY,
    });
  }, []);

  const editor = useEditor();

  function createPrompt(currentImage: string | undefined) {
    let prompt = "";

    if (currentImage) {
      prompt +=
        "I've attached two images. The first one is the original image that I want to edit. Second image is that image with some drawings on it and notes for you to edit. If there is text on the image, don't add it to the final image, it's just explanation. ";
    } else {
      prompt +=
        "I've attached a drawing image with notes for you to create/edit. Follow the drawing to the best of your ability!!! If there is text on the image, don't add it to the final image, it's just explanation.";
    }

    prompt +=
      "IMPORTANT: Follow the style prompt EXACTLY to edit the image. The style prompt should be your guide for the visual style and appearance. ";
    prompt += "Style prompt: " + stylePrompt + " ";

    if (contentPrompt) {
      prompt +=
        "Content prompt (secondary to style), DRAWING IS PRIORITY: " +
        contentPrompt;
    }

    return prompt;
  }

  const editImage = async () => {
    // Get the selected shape (frame) to edit
    const selectedShape = editor.getOnlySelectedShape();
    if (!selectedShape || selectedShape.type !== "frame") {
      alert("Please select a frame to edit");
      return;
    }

    // Store the selected frame ID for later use
    const selectedFrameId = selectedShape.id;

    const image = await createEditImage(selectedFrameId);

    // Get the current image for this specific frame
    const currentImage = frameImages.get(selectedFrameId);
    const imageUrls = currentImage ? [currentImage, image] : [image];

    const result = await fal.subscribe("fal-ai/gemini-25-flash-image/edit", {
      input: {
        prompt: createPrompt(currentImage),
        image_urls: imageUrls,
      },
      logs: true,
      onQueueUpdate: (update) => {
        if (update.status === "IN_PROGRESS") {
          update.logs.map((log) => log.message).forEach(console.log);
        }
      },
    });
    console.log(result.data);
    console.log(result.requestId);

    // Update the current image for this specific frame
    setFrameImages((prev) =>
      new Map(prev).set(selectedFrameId, result.data.images[0].url)
    );

    deleteAllShapes();
    addImageToCanvas(result.data.images[0].url, selectedFrameId);
  };

  const createEditImage = async (frameId: TLShapeId) => {
    const frameShape = editor.getShape(frameId);
    if (!frameShape) return alert("No frame shape found");
    const { blob } = await editor.toImage([frameId], {
      format: "png",
      background: false,
    });

    const file = new File([blob], "hello.png", {
      type: "image/png",
    });
    const url = await fal.storage.upload(file);

    return url;
  };

  const deleteAllShapes = async () => {
    const shapeIds = editor.getCurrentPageShapeIds();
    if (shapeIds.size === 0) return alert("No shapes on the canvas");
    // Filter out shapes of type 'frame'
    const nonFrameShapeIds = [...shapeIds].filter((id) => {
      const shape = editor.getShape(id);
      return shape && shape.type !== "frame";
    });
    if (nonFrameShapeIds.length === 0)
      return alert("No deletable shapes on the canvas");
    editor.deleteShapes(nonFrameShapeIds);
  };

  const addImageToCanvas = async (url: string, frameId: TLShapeId) => {
    const assetId = AssetRecordType.createId();
    const imageWidth = 1080;
    const imageHeight = 1080;

    editor.createAssets([
      {
        id: assetId,
        type: "image",
        typeName: "asset",
        props: {
          name: "uploaded-image.png",
          src: url, // Use the provided URL
          w: imageWidth,
          h: imageHeight,
          mimeType: "image/png",
          isAnimated: false,
        },
        meta: {},
      },
    ]);

    const frameShape = editor.getShape(frameId);

    const shapeId = createShapeId();

    editor.createShape({
      id: shapeId,
      type: "image",
      x: frameShape?.x || 0,
      y: frameShape?.y || 0,
      props: {
        assetId,
        w: imageWidth,
        h: imageHeight,
      },
    });

    editor.reparentShapes([shapeId], frameId);
  };

  return (
    <div className="absolute top-4 left-4 w-100 flex flex-col gap-4">
      <div className="flex flex-col gap-2 bg-white shadow-sm rounded-lg p-2">
        Current image for selected frame
        {(() => {
          const selectedShape = editor.getOnlySelectedShape();
          const selectedFrameId = selectedShape?.id;
          const currentImage = selectedFrameId
            ? frameImages.get(selectedFrameId)
            : undefined;

          return currentImage ? (
            <img
              src={currentImage}
              alt="Current image"
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="w-full h-32 bg-gray-100 border-2 border-dashed border-gray-300 rounded-md flex items-center justify-center text-gray-500">
              {selectedShape?.type === "frame"
                ? "No image loaded for this frame"
                : "Select a frame to see its image"}
            </div>
          );
        })()}
      </div>
      <div className="flex flex-col gap-2 bg-white shadow-sm rounded-lg p-2">
        Style prompt
        <input
          type="text"
          className="border border-gray-300 rounded-md p-2"
          value={stylePrompt}
          onChange={(e) => setStylePrompt(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2 bg-white shadow-sm rounded-lg p-2">
        Content prompt
        <input
          type="text"
          className="border border-gray-300 rounded-md p-2"
          value={contentPrompt}
          onChange={(e) => setContentPrompt(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-2 bg-white shadow-sm rounded-lg p-2">
        <button onClick={editImage}>Submit edit</button>
      </div>
    </div>
  );
}

function App() {
  function onMount(editor: Editor) {
    console.log("onMount");
    editor.createShape({
      id: createShapeId("frame"),
      type: "frame",
      x: 400,
      y: 400,
      props: {
        w: 1080,
        h: 1080,
        color: "red",
      },
    });
  }

  return (
    <div className="h-screen w-screen">
      <Tldraw onMount={onMount}>
        <InsideContext />
      </Tldraw>
    </div>
  );
}

export default App;

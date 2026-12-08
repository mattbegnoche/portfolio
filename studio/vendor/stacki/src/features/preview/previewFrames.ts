import { assert } from '../../../shared/core/assert';
import {
  CANVAS_CONTEXT_LIMITS,
  CANVAS_CONTEXT_MESSAGE,
  canvasContextComponent,
  canvasContextSelection,
  parseCanvasContextReply,
  type CanvasPageContext,
} from '../../../shared/properties/canvasPageContext';

export const PREVIEW_FRAMES_MAX = 16;
export const PREVIEW_FRAME_ANSWER_MS = 3_000;

export type FramesAnswer = 'answered' | 'silent' | 'none';

type FrameElement = () => HTMLIFrameElement | undefined;

const frames = new Map<string, FrameElement>();
let asked = 0;

export function registerPreviewFrame(frameId: string, element: FrameElement): () => void {
  assert(frameId.length > 0, 'A frame id is never empty');
  if (frames.size < PREVIEW_FRAMES_MAX) {
    frames.set(frameId, element);
  }
  assert(frames.size <= PREVIEW_FRAMES_MAX, 'The frames asked are bounded');
  return () => {
    if (frames.get(frameId) === element) {
      frames.delete(frameId);
    }
  };
}

export async function askPreviewFrames(): Promise<FramesAnswer> {
  const windows: Window[] = [];
  for (const element of frames.values()) {
    const target = element()?.contentWindow;
    if (target) {
      windows.push(target);
    }
  }
  if (windows.length === 0) {
    return 'none';
  }
  const answers = await Promise.all(windows.map(askFrame));
  return answers.every(Boolean) ? 'answered' : 'silent';
}

function askFrame(target: Window): Promise<boolean> {
  asked += 1;
  const id = asked;
  return new Promise((resolve) => {
    const finish = (outcome: 'answered' | 'silent'): void => {
      window.removeEventListener('message', receive);
      window.clearTimeout(timer);
      resolve(outcome === 'answered');
    };
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.source === target && isAliveReply(event.data, id)) {
        finish('answered');
      }
    };
    window.addEventListener('message', receive);
    const timer = window.setTimeout(() => finish('silent'), PREVIEW_FRAME_ANSWER_MS);
    target.postMessage({ type: 'avb:alive', id }, '*');
  });
}

function isAliveReply(data: unknown, id: number): boolean {
  if (typeof data !== 'object' || data === null) {
    return false;
  }
  return 'type' in data && data.type === 'avb:alive-reply' && 'id' in data && data.id === id;
}

export async function askPreviewContext(file: string, selected: string | undefined): Promise<CanvasPageContext | undefined> {
  const component = canvasContextComponent(file);
  const selection = canvasContextSelection(selected);
  const target = firstFrameWindow();
  if (target === undefined) {
    return undefined;
  }
  asked += 1;
  const id = asked;
  return new Promise((resolve) => {
    const finish = (context: CanvasPageContext | undefined): void => {
      window.removeEventListener('message', receive);
      window.clearTimeout(timer);
      resolve(context);
    };
    const receive = (event: MessageEvent<unknown>): void => {
      if (event.source !== target) {
        return;
      }
      const context = parseCanvasContextReply(event.data, id);
      if (context !== undefined) {
        finish(context);
      }
    };
    window.addEventListener('message', receive);
    const timer = window.setTimeout(() => finish(undefined), CANVAS_CONTEXT_LIMITS.answerMsMax);
    const question = {
      type: CANVAS_CONTEXT_MESSAGE.ask,
      id,
      ...(component === undefined ? {} : { component }),
      ...(selection === undefined ? {} : { selection }),
    };
    target.postMessage(question, '*');
  });
}

export function tellPreviewScroll(step: 'stash' | 'restore'): void {
  const type = step === 'stash' ? 'avb:scroll-stash' : 'avb:scroll-return';
  assert(type.startsWith('avb:scroll-'), 'A scroll word is one of the frame’s own');
  firstFrameWindow()?.postMessage({ type }, '*');
}

function firstFrameWindow(): Window | undefined {
  for (const element of frames.values()) {
    const target = element()?.contentWindow;
    if (target) {
      return target;
    }
  }
  return undefined;
}

import { useEffect, useRef, useState } from "react";

interface ResponseBlockProps {
  text: string;
}

type TransformAction = "condense" | "expand";

interface Point {
  x: number;
  y: number;
}

interface DeepDivePosition {
  top: number;
  left: number;
  placement: "above" | "below";
}

function ResponseBlock({ text }: ResponseBlockProps) {
  const [displayedText, setDisplayedText] = useState(text);

  const [gesture, setGesture] = useState("");

  const [isTransforming, setIsTransforming] = useState(false);

  // Status feedback disappears after a short pause; no permanent "no gesture" label.
  useEffect(() => {
    if (!gesture) return;
    const timer = window.setTimeout(() => setGesture(""), 3200);
    return () => window.clearTimeout(timer);
  }, [gesture]);

  // Smart Reading Anchor: stores a word rather than a fragile pixel offset.
  const readingAnchorRef = useRef<number | null>(null);
  const [readingAnchor, setReadingAnchor] = useState<number | null>(null);
  const [showResume, setShowResume] = useState(false);
  const lastScrollRef = useRef({ y: 0, time: 0 });
  const dwellTimerRef = useRef<number | null>(null);
  const anchorLockedRef = useRef(false);
  const navigatingBackRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);

  // --------------------------------------------------
  // Lasso
  // --------------------------------------------------

  const [selectedWordIndexes, setSelectedWordIndexes] = useState<number[]>([]);

  const [lassoPoints, setLassoPoints] = useState<Point[]>([]);

  const [isLassoing, setIsLassoing] = useState(false);

  // --------------------------------------------------
  // Deep Dive
  // --------------------------------------------------

  const [deepDiveText, setDeepDiveText] = useState("");

  const [isElaborating, setIsElaborating] = useState(false);

  const [deepDivePosition, setDeepDivePosition] =
    useState<DeepDivePosition | null>(null);

  const [showDeepDive, setShowDeepDive] = useState(false);

  // --------------------------------------------------
  // Pinch refs
  // --------------------------------------------------

  // One classifier owns all two-finger gestures.
  const twoFinger = useRef<{
    start: [Point, Point];
    latest: [Point, Point];
    mode: "pending" | "pinch" | "swipe";
  } | null>(null);
  const ignoreRemainingTouches = useRef(false);

  const historyRef = useRef({ past: [] as string[], future: [] as string[] });
  const displayedTextRef = useRef(text);
  const busyRef = useRef(false);
  const commitText = (next: string) => {
    const previous = displayedTextRef.current;
    if (next === previous) return;
    historyRef.current = {
      past: [...historyRef.current.past, previous],
      future: [],
    };
    displayedTextRef.current = next;
    setDisplayedText(next);
  };
  const undo = () => {
    if (busyRef.current || !historyRef.current.past.length) return;
    const previous =
      historyRef.current.past[historyRef.current.past.length - 1];
    historyRef.current = {
      past: historyRef.current.past.slice(0, -1),
      future: [displayedTextRef.current, ...historyRef.current.future],
    };
    displayedTextRef.current = previous;
    setDisplayedText(previous);
    setShowDeepDive(false);
    setSelectedWordIndexes([]);
    setGesture("UNDO → Previous version restored");
  };
  const redo = () => {
    if (busyRef.current || !historyRef.current.future.length) return;
    const next = historyRef.current.future[0];
    historyRef.current = {
      past: [...historyRef.current.past, displayedTextRef.current],
      future: historyRef.current.future.slice(1),
    };
    displayedTextRef.current = next;
    setDisplayedText(next);
    setShowDeepDive(false);
    setSelectedWordIndexes([]);
    setGesture("REDO → Change reapplied");
  };

  // --------------------------------------------------
  // Scrub refs
  // --------------------------------------------------

  const scrubDirection = useRef<"left" | "right" | null>(null);

  const scrubDirectionChanges = useRef(0);

  const scrubSegmentStartX = useRef(0);

  const scrubDetected = useRef(false);

  // --------------------------------------------------
  // DOM refs
  // --------------------------------------------------

  const responseRef = useRef<HTMLDivElement>(null);

  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  // --------------------------------------------------
  // Reset when a new response arrives
  // --------------------------------------------------

  useEffect(() => {
    displayedTextRef.current = text;
    setDisplayedText(text);
    readingAnchorRef.current = null;
    anchorLockedRef.current = false;
    if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
    dwellTimerRef.current = null;
    setReadingAnchor(null);
    setShowResume(false);
    historyRef.current = { past: [], future: [] };
    twoFinger.current = null;
    ignoreRemainingTouches.current = false;

    setLassoPoints([]);
    setSelectedWordIndexes([]);

    setDeepDiveText("");
    setDeepDivePosition(null);
    setShowDeepDive(false);

    setIsLassoing(false);
    setIsElaborating(false);

    scrubDirection.current = null;
    scrubDirectionChanges.current = 0;
    scrubDetected.current = false;
  }, [text]);

  // --------------------------------------------------
  // Words
  // --------------------------------------------------

  const words = displayedText.split(/\s+/);

  // --------------------------------------------------
  // Smart Reading Anchor: confirm reading after a stationary dwell.
  // Fast travel toward the composer freezes the last confirmed anchor.
  // --------------------------------------------------
  useEffect(() => {
    const clearDwell = () => {
      if (dwellTimerRef.current !== null) {
        window.clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    };

    const onScroll = () => {
      const response = responseRef.current;
      if (!response || navigatingBackRef.current) return;

      const now = performance.now();
      const y = window.scrollY;
      const previous = lastScrollRef.current;
      const elapsed = now - previous.time;
      const dy = y - previous.y;
      const speed = elapsed > 0 ? Math.abs(dy) / elapsed : 0;
      lastScrollRef.current = { y, time: now };

      const rect = response.getBoundingClientRect();
      const vh = window.innerHeight;
      const isBelowResponse = rect.bottom < vh * 0.48;
      const isReadingResponse = rect.top < vh * 0.65 && rect.bottom > vh * 0.65;

      // Do not let a quick trip to the composer replace a valid anchor.
      // Large jumps cover scrollbar dragging as well as fast touch scrolling.
      if (readingAnchorRef.current !== null && dy > 0 &&
          (speed > 1.1 || dy > 110)) {
        anchorLockedRef.current = true;
      }

      // Moving upward into the response signals a new reading session.
      // A fast downward trip remains protected until the user deliberately
      // settles on another passage (not at the end near the composer).
      if (dy < -8 && isReadingResponse) {
        anchorLockedRef.current = false;
      }

      clearDwell();
      if (isReadingResponse && !busyRef.current) {
        // The timer restarts on every scroll event. Only a real pause counts.
        dwellTimerRef.current = window.setTimeout(() => {
          dwellTimerRef.current = null;
          if (navigatingBackRef.current || busyRef.current) return;
          const currentRect = response.getBoundingClientRect();
          if (!(currentRect.top < vh * 0.65 && currentRect.bottom > vh * 0.65)) return;
          // Never replace an anchor with the last lines of the response while
          // the user is travelling to the composer.
          if (anchorLockedRef.current && currentRect.bottom < vh * 1.15) return;

          const targetY = vh * 0.43;
          let bestIndex: number | null = null;
          let bestDistance = Infinity;
          wordRefs.current.forEach((element, index) => {
            if (!element) return;
            const r = element.getBoundingClientRect();
            if (r.bottom < vh * 0.2 || r.top > vh * 0.7) return;
            const distance = Math.abs((r.top + r.bottom) / 2 - targetY);
            if (distance < bestDistance) {
              bestDistance = distance;
              bestIndex = index;
            }
          });
          if (bestIndex !== null) {
            readingAnchorRef.current = bestIndex;
            anchorLockedRef.current = false;
            setReadingAnchor(bestIndex);
          }
        }, 1200);
      }

      setShowResume(isBelowResponse && readingAnchorRef.current !== null);
    };

    lastScrollRef.current = { y: window.scrollY, time: performance.now() };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    return () => {
      clearDwell();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [displayedText]);

  useEffect(() => () => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    if (dwellTimerRef.current !== null) window.clearTimeout(dwellTimerRef.current);
  }, []);

  const resumeReading = () => {
    const index = readingAnchorRef.current;
    if (index === null) return;
    const element = wordRefs.current[index];
    if (!element) return;
    navigatingBackRef.current = true;
    setShowResume(false);
    element.scrollIntoView({ behavior: "smooth", block: "center" });
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => {
      navigatingBackRef.current = false;
      anchorLockedRef.current = false;
      lastScrollRef.current = { y: window.scrollY, time: performance.now() };
    }, 1000);
  };

  // --------------------------------------------------
  // Close Deep Dive
  // --------------------------------------------------

  const closeDeepDive = () => {
    setShowDeepDive(false);
    setDeepDiveText("");
    setDeepDivePosition(null);
    setSelectedWordIndexes([]);

    setGesture("Deep Dive closed");
  };

  // --------------------------------------------------
  // Deep Dive position
  // --------------------------------------------------

  const calculateDeepDivePosition = (indexes: number[]) => {
    if (!responseRef.current || indexes.length === 0) {
      return null;
    }

    const responseRect = responseRef.current.getBoundingClientRect();

    const selectedRects = indexes
      .map((index) => wordRefs.current[index]?.getBoundingClientRect())
      .filter((rect): rect is DOMRect => rect !== undefined);

    if (selectedRects.length === 0) {
      return null;
    }

    const selectionLeft = Math.min(...selectedRects.map((rect) => rect.left));

    const selectionRight = Math.max(...selectedRects.map((rect) => rect.right));

    const selectionTop = Math.min(...selectedRects.map((rect) => rect.top));

    const selectionBottom = Math.max(
      ...selectedRects.map((rect) => rect.bottom),
    );

    const CARD_WIDTH = 300;
    const CARD_HEIGHT = 230;
    const GAP = 12;

    const selectionCenter = (selectionLeft + selectionRight) / 2;

    let left = selectionCenter - responseRect.left - CARD_WIDTH / 2;

    const MIN_LEFT = 8;

    const MAX_LEFT = Math.max(8, responseRect.width - CARD_WIDTH - 8);

    left = Math.max(MIN_LEFT, Math.min(left, MAX_LEFT));

    const spaceBelow = window.innerHeight - selectionBottom;

    const spaceAbove = selectionTop;

    let top: number;

    let placement: "above" | "below";

    if (spaceBelow >= CARD_HEIGHT + GAP || spaceBelow >= spaceAbove) {
      top = selectionBottom - responseRect.top + GAP;

      placement = "below";
    } else {
      top = selectionTop - responseRect.top - CARD_HEIGHT - GAP;

      placement = "above";

      top = Math.max(8, top);
    }

    return {
      top,
      left,
      placement,
    };
  };

  // --------------------------------------------------
  // Pinch transformation
  // --------------------------------------------------

  const transformText = async (action: TransformAction) => {
    if (isTransforming || isElaborating) {
      return;
    }

    try {
      busyRef.current = true;
      setIsTransforming(true);

      setShowDeepDive(false);
      setDeepDiveText("");
      setDeepDivePosition(null);
      setSelectedWordIndexes([]);
      setLassoPoints([]);

      if (action === "condense") {
        setGesture("Condensing...");
      } else {
        setGesture("Expanding...");
      }

      const result = await fetch("/api/transform", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          text: displayedText,
          action,
        }),
      });

      if (!result.ok) {
        throw new Error("Failed to transform text");
      }

      const data = await result.json();

      commitText(data.text);

      if (action === "condense") {
        setGesture("PINCH IN → Condensed");
      } else {
        setGesture("PINCH OUT → Expanded");
      }
    } catch (error) {
      console.error("Transformation error:", error);

      setGesture("Transformation failed");
    } finally {
      busyRef.current = false;
      setIsTransforming(false);
    }
  };

  // --------------------------------------------------
  // Elaborate
  // --------------------------------------------------

  const elaborateSelection = async (indexes: number[]) => {
    if (indexes.length === 0 || isElaborating) {
      return;
    }

    const selectedText = indexes.map((index) => words[index]).join(" ");

    try {
      setIsElaborating(true);

      setDeepDiveText("");

      const position = calculateDeepDivePosition(indexes);

      setDeepDivePosition(position);

      setShowDeepDive(true);

      setGesture("Exploring...");

      const result = await fetch("/api/elaborate", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          selectedText,
          context: displayedText,
        }),
      });

      if (!result.ok) {
        throw new Error("Failed to elaborate");
      }

      const data = await result.json();

      setDeepDiveText(data.text);

      setGesture("Deep Dive ready");
    } catch (error) {
      console.error("Elaboration error:", error);

      setDeepDiveText("Unable to load this explanation.");

      setGesture("Deep Dive failed");
    } finally {
      setIsElaborating(false);
    }
  };

  // --------------------------------------------------
  // Rewrite response after scrub
  // --------------------------------------------------

  const rewriteText = async () => {
    if (isTransforming || isElaborating) {
      return;
    }

    try {
      busyRef.current = true;
      setIsTransforming(true);

      // Rewrite replaces the whole response,
      // so close any existing Deep Dive.
      setShowDeepDive(false);
      setDeepDiveText("");
      setDeepDivePosition(null);
      setSelectedWordIndexes([]);
      setLassoPoints([]);

      setGesture("Rewriting...");

      const result = await fetch("/api/rewrite", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          text: displayedText,
        }),
      });

      if (!result.ok) {
        throw new Error("Failed to rewrite text");
      }

      const data = await result.json();

      commitText(data.text);

      setGesture("SCRUB → Rewritten");
    } catch (error) {
      console.error("Rewrite error:", error);

      setGesture("Rewrite failed");
    } finally {
      busyRef.current = false;
      setIsTransforming(false);
    }
  };

  // --------------------------------------------------
  // Two-finger gesture classification is handled by touch events below.

  // --------------------------------------------------
  // Coordinates
  // --------------------------------------------------

  const getRelativePoint = (touch: React.Touch): Point | null => {
    if (!responseRef.current) {
      return null;
    }

    const rect = responseRef.current.getBoundingClientRect();

    return {
      x: touch.clientX - rect.left,

      y: touch.clientY - rect.top,
    };
  };

  // --------------------------------------------------
  // Distance
  // --------------------------------------------------

  const getDistance = (point1: Point, point2: Point) => {
    const deltaX = point2.x - point1.x;

    const deltaY = point2.y - point1.y;

    return Math.sqrt(deltaX * deltaX + deltaY * deltaY);
  };

  // --------------------------------------------------
  // Closed lasso
  // --------------------------------------------------

  const isLassoClosed = (points: Point[]) => {
    if (points.length < 10) {
      return false;
    }

    const firstPoint = points[0];

    const lastPoint = points[points.length - 1];

    const closingDistance = getDistance(firstPoint, lastPoint);

    return closingDistance <= 50;
  };

  // --------------------------------------------------
  // Point inside polygon
  // --------------------------------------------------

  const isPointInsidePolygon = (point: Point, polygon: Point[]) => {
    let inside = false;

    const { x, y } = point;

    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const xi = polygon[i].x;

      const yi = polygon[i].y;

      const xj = polygon[j].x;

      const yj = polygon[j].y;

      const intersects =
        yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

      if (intersects) {
        inside = !inside;
      }
    }

    return inside;
  };

  // --------------------------------------------------
  // Words inside lasso
  // --------------------------------------------------

  const findWordsInsideLasso = (polygon: Point[]) => {
    if (!responseRef.current) {
      return [];
    }

    const responseRect = responseRef.current.getBoundingClientRect();

    const selectedIndexes: number[] = [];

    wordRefs.current.forEach((wordElement, index) => {
      if (!wordElement) {
        return;
      }

      const wordRect = wordElement.getBoundingClientRect();

      const centerX = wordRect.left + wordRect.width / 2 - responseRect.left;

      const centerY = wordRect.top + wordRect.height / 2 - responseRect.top;

      if (
        isPointInsidePolygon(
          {
            x: centerX,
            y: centerY,
          },
          polygon,
        )
      ) {
        selectedIndexes.push(index);
      }
    });

    return selectedIndexes;
  };

  // --------------------------------------------------
  // Scrub detection
  // --------------------------------------------------

  const updateScrubDetection = (point: Point) => {
    const MIN_SEGMENT_DISTANCE = 35;

    const dx = point.x - scrubSegmentStartX.current;

    if (Math.abs(dx) < MIN_SEGMENT_DISTANCE) {
      return;
    }

    const newDirection: "left" | "right" = dx > 0 ? "right" : "left";

    // First meaningful movement
    // establishes initial direction.
    if (scrubDirection.current === null) {
      scrubDirection.current = newDirection;

      scrubSegmentStartX.current = point.x;

      return;
    }

    // Continue travelling in same direction.
    if (newDirection === scrubDirection.current) {
      return;
    }

    // Direction reversed.
    scrubDirectionChanges.current += 1;

    scrubDirection.current = newDirection;

    scrubSegmentStartX.current = point.x;

    // Three reversals = scrub.
    if (scrubDirectionChanges.current >= 3) {
      scrubDetected.current = true;

      setIsLassoing(false);
      setLassoPoints([]);

      // Perform the actual rewrite.
      rewriteText();
    }
  };

  // --------------------------------------------------
  // --------------------------------------------------
  // Two-finger tracking (pinch versus horizontal swipe)
  // --------------------------------------------------
  const touchPair = (touches: React.TouchList): [Point, Point] | null => {
    if (touches.length !== 2) return null;
    const a = getRelativePoint(touches[0]);
    const b = getRelativePoint(touches[1]);
    return a && b ? [a, b] : null;
  };

  const trackTwoFingers = (touches: React.TouchList) => {
    const pair = touchPair(touches);
    if (!pair) return;
    if (!twoFinger.current) {
      twoFinger.current = { start: pair, latest: pair, mode: "pending" };
      setGesture("Two-finger gesture detected...");
      return;
    }
    const session = twoFinger.current;
    session.latest = pair;
    const startDist = getDistance(...session.start);
    const endDist = getDistance(...pair);
    const distChange = endDist - startDist;
    const dx1 = pair[0].x - session.start[0].x;
    const dx2 = pair[1].x - session.start[1].x;
    const dy1 = pair[0].y - session.start[0].y;
    const dy2 = pair[1].y - session.start[1].y;
    if (session.mode === "pending") {
      // Lock classification to prevent a swipe becoming a pinch midway.
      if (Math.abs(distChange) > Math.max(25, startDist * 0.12)) {
        session.mode = "pinch";
        setGesture("Pinching...");
      } else if (
        Math.abs(dx1) > 35 &&
        Math.abs(dx2) > 35 &&
        Math.sign(dx1) === Math.sign(dx2) &&
        Math.abs(dy1) < 35 &&
        Math.abs(dy2) < 35 &&
        Math.abs(distChange) < 25
      ) {
        session.mode = "swipe";
        setGesture("Two-finger swipe...");
      }
    }
  };

  const finishTwoFingers = () => {
    const session = twoFinger.current;
    twoFinger.current = null;
    if (!session) return;
    if (busyRef.current || isElaborating) return;
    const startDist = getDistance(...session.start);
    const endDist = getDistance(...session.latest);
    const ratio = startDist ? endDist / startDist : 1;
    if (session.mode === "pinch") {
      if (ratio > 1.15) void transformText("expand");
      else if (ratio < 0.85) void transformText("condense");
      else setGesture("Pinch too small — try again");
    } else if (session.mode === "swipe") {
      const dx1 = session.latest[0].x - session.start[0].x;
      const dx2 = session.latest[1].x - session.start[1].x;
      const dy1 = session.latest[0].y - session.start[0].y;
      const dy2 = session.latest[1].y - session.start[1].y;
      if (
        Math.abs(dx1) >= 80 &&
        Math.abs(dx2) >= 80 &&
        Math.sign(dx1) === Math.sign(dx2) &&
        Math.abs(dy1) < 35 &&
        Math.abs(dy2) < 35 &&
        Math.abs(endDist - startDist) < 25
      ) {
        if (dx1 < 0) undo();
        else redo();
      } else setGesture("Swipe too short — try again");
    } else setGesture("Gesture not recognized");
  };

  // --------------------------------------------------
  // Touch start
  // --------------------------------------------------
  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length >= 2) {
      ignoreRemainingTouches.current = true;
      setIsLassoing(false);
      setLassoPoints([]);
      scrubDetected.current = false;
      if (event.touches.length === 2) trackTwoFingers(event.touches);
      else twoFinger.current = null;
      return;
    }
    if (ignoreRemainingTouches.current || isTransforming || isElaborating)
      return;
    const point = getRelativePoint(event.touches[0]);
    if (!point) return;
    scrubDirection.current = null;
    scrubDirectionChanges.current = 0;
    scrubSegmentStartX.current = point.x;
    scrubDetected.current = false;
    setShowDeepDive(false);
    setDeepDiveText("");
    setDeepDivePosition(null);
    setSelectedWordIndexes([]);
    setIsLassoing(true);
    setLassoPoints([point]);
    setGesture("Drawing...");
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (event.touches.length >= 2) {
      if (event.touches.length === 2) trackTwoFingers(event.touches);
      return;
    }
    if (
      ignoreRemainingTouches.current ||
      scrubDetected.current ||
      isTransforming
    )
      return;
    const point = getRelativePoint(event.touches[0]);
    if (!point) return;
    updateScrubDetection(point);
    if (scrubDetected.current) return;
    if (isLassoing) setLassoPoints((current) => [...current, point]);
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (ignoreRemainingTouches.current) {
      if (twoFinger.current && event.touches.length < 2) finishTwoFingers();
      if (event.touches.length === 0) ignoreRemainingTouches.current = false;
      setIsLassoing(false);
      setLassoPoints([]);
      return;
    }
    if (scrubDetected.current) {
      setIsLassoing(false);
      setLassoPoints([]);
      return;
    }
    if (!isLassoing || event.touches.length > 0) return;
    setIsLassoing(false);
    if (lassoPoints.length < 10) {
      setLassoPoints([]);
      setGesture("Gesture not recognized");
      return;
    }
    if (!isLassoClosed(lassoPoints)) {
      setGesture("Lasso not closed");
      setTimeout(() => setLassoPoints([]), 500);
      return;
    }
    const indexes = findWordsInsideLasso(lassoPoints);
    if (!indexes.length) {
      setGesture("No text selected");
      setLassoPoints([]);
      return;
    }
    setSelectedWordIndexes(indexes);
    setLassoPoints([]);
    void elaborateSelection(indexes);
  };

  const handleTouchCancel = (event: React.TouchEvent<HTMLDivElement>) => {
    twoFinger.current = null;
    if (event.touches.length === 0) ignoreRemainingTouches.current = false;
    setIsLassoing(false);
    setLassoPoints([]);
  };

  // --------------------------------------------------
  // Lasso SVG path
  // --------------------------------------------------

  const createLassoPath = () => {
    if (lassoPoints.length === 0) {
      return "";
    }

    const firstPoint = lassoPoints[0];

    let path = `M ${firstPoint.x} ${firstPoint.y}`;

    for (let i = 1; i < lassoPoints.length; i++) {
      path += ` L ${lassoPoints[i].x} ${lassoPoints[i].y}`;
    }

    if (!isLassoing && isLassoClosed(lassoPoints)) {
      path += " Z";
    }

    return path;
  };

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <>
      <div
        ref={responseRef}
        className={`response-block ${isTransforming ? "transforming" : ""}`}
        style={{
          touchAction: "none",
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
      >
        <div className="response-text">
          {words.map((word, index) => (
            <span
              key={`${word}-${index}`}
              ref={(element) => {
                wordRefs.current[index] = element;
              }}
              className={
                selectedWordIndexes.includes(index) ? "selected-word" : ""
              }
            >
              {word}
              {index < words.length - 1 ? " " : ""}
            </span>
          ))}
        </div>

        {/* Lasso drawing */}

        {lassoPoints.length > 0 && (
          <svg className="lasso-overlay">
            <path d={createLassoPath()} className="lasso-path" />
          </svg>
        )}

        {/* Floating Deep Dive */}

        {showDeepDive && deepDivePosition && (
          <div
            className={`deep-dive-popover ${deepDivePosition.placement}`}
            style={{
              top: deepDivePosition.top,

              left: deepDivePosition.left,
            }}
            onTouchStart={(event) => {
              event.stopPropagation();
            }}
          >
            <div className="deep-dive-header">
              <span className="deep-dive-title">Explaining selected text</span>

              <button
                className="deep-dive-close"
                onClick={closeDeepDive}
                aria-label="Close Deep Dive"
              >
                ×
              </button>
            </div>

            <div className="deep-dive-content">
              {isElaborating ? (
                <div className="deep-dive-loading" role="status"><span className="loading-dot" aria-hidden="true" /> Finding more detail...</div>
              ) : (
                <div className="deep-dive-text">{deepDiveText}</div>
              )}
            </div>
          </div>
        )}
      </div>

      {showResume && readingAnchor !== null && (
        <button
          type="button"
          onClick={resumeReading}
          aria-label="Resume reading where you left off"
          style={{
            position: "fixed",
            right: 16,
            bottom: 90,
            width: "auto",
            maxWidth: "calc(100vw - 32px)",
            marginTop: 0,
            zIndex: 1000,
            border: "1px solid #cbd5e1",
            borderRadius: 999,
            padding: "12px 16px",
            background: "#ffffff",
            color: "#0f172a",
            boxShadow: "0 4px 16px rgba(0,0,0,.14)",
            fontSize: 14,
            fontWeight: 600,
          }}
        >
          ↖ Resume reading
        </button>
      )}

      {gesture && <p className="gesture-status" role="status" aria-live="polite">{gesture}</p>}
    </>
  );
}

export default ResponseBlock;

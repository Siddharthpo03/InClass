import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import styles from "./PhotoCropper.module.css";

// Square crop with a round preview, for profile photos.
// Drag to move, slider / mouse wheel / two-finger pinch to zoom.
// Calls onSave(blob) with a 512x512 JPEG.

const OUTPUT_SIZE = 512;
const MAX_ZOOM = 4;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const PhotoCropper = ({ file, onCancel, onSave, saving = false }) => {
    const viewportRef = useRef(null);
    const imageRef = useRef(null);
    const pointers = useRef(new Map());
    const pinchStart = useRef(null);

    const [src, setSrc] = useState("");
    const [natural, setNatural] = useState(null); // { w, h }
    const [viewport, setViewport] = useState(0);
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [error, setError] = useState("");

    // Load the picked file
    useEffect(() => {
        if (!file) return undefined;
        const url = URL.createObjectURL(file);
        setSrc(url);
        setNatural(null);
        setZoom(1);
        setError("");
        return () => URL.revokeObjectURL(url);
    }, [file]);

    // Measure the square viewport (it is responsive)
    useLayoutEffect(() => {
        const el = viewportRef.current;
        if (!el) return undefined;
        const measure = () => setViewport(el.getBoundingClientRect().width);
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    const baseScale = natural && viewport ? viewport / Math.min(natural.w, natural.h) : 1;
    const scale = baseScale * zoom;

    const clampOffset = useCallback(
        (x, y, s = scale) => {
            if (!natural || !viewport) return { x, y };
            return {
                x: clamp(x, viewport - natural.w * s, 0),
                y: clamp(y, viewport - natural.h * s, 0),
            };
        },
        [natural, viewport, scale],
    );

    // Center the image once it and the viewport are known
    useEffect(() => {
        if (!natural || !viewport) return;
        const s = viewport / Math.min(natural.w, natural.h);
        setOffset({
            x: (viewport - natural.w * s) / 2,
            y: (viewport - natural.h * s) / 2,
        });
    }, [natural, viewport]);

    // Zoom around a point of the viewport (defaults to the center)
    const applyZoom = useCallback(
        (nextZoom, focusX = viewport / 2, focusY = viewport / 2) => {
            if (!natural || !viewport) return;
            const z = clamp(nextZoom, 1, MAX_ZOOM);
            const nextScale = baseScale * z;
            setOffset((current) => {
                const imageX = (focusX - current.x) / scale;
                const imageY = (focusY - current.y) / scale;
                return clampOffset(focusX - imageX * nextScale, focusY - imageY * nextScale, nextScale);
            });
            setZoom(z);
        },
        [natural, viewport, baseScale, scale, clampOffset],
    );

    // ---- pointer: drag with one finger/mouse, pinch with two ----
    const handlePointerDown = (event) => {
        if (saving) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            pinchStart.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom };
        }
    };

    const handlePointerMove = (event) => {
        const previous = pointers.current.get(event.pointerId);
        if (!previous) return;
        const point = { x: event.clientX, y: event.clientY };
        pointers.current.set(event.pointerId, point);

        if (pointers.current.size === 2 && pinchStart.current) {
            const [a, b] = [...pointers.current.values()];
            const distance = Math.hypot(a.x - b.x, a.y - b.y);
            const rect = viewportRef.current.getBoundingClientRect();
            applyZoom(
                pinchStart.current.zoom * (distance / pinchStart.current.distance),
                (a.x + b.x) / 2 - rect.left,
                (a.y + b.y) / 2 - rect.top,
            );
            return;
        }

        if (pointers.current.size === 1) {
            const dx = point.x - previous.x;
            const dy = point.y - previous.y;
            setOffset((current) => clampOffset(current.x + dx, current.y + dy));
        }
    };

    const handlePointerUp = (event) => {
        pointers.current.delete(event.pointerId);
        if (pointers.current.size < 2) pinchStart.current = null;
    };

    // Mouse wheel zoom (passive: false so the page doesn't scroll)
    useEffect(() => {
        const el = viewportRef.current;
        if (!el) return undefined;
        const onWheel = (event) => {
            event.preventDefault();
            const rect = el.getBoundingClientRect();
            applyZoom(
                zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1),
                event.clientX - rect.left,
                event.clientY - rect.top,
            );
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, [applyZoom, zoom]);

    // Arrow keys / +/- for keyboard users
    const handleKeyDown = (event) => {
        const step = 10;
        const moves = {
            ArrowLeft: [step, 0],
            ArrowRight: [-step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
        };
        if (moves[event.key]) {
            event.preventDefault();
            const [dx, dy] = moves[event.key];
            setOffset((current) => clampOffset(current.x + dx, current.y + dy));
        } else if (event.key === "+" || event.key === "=") {
            applyZoom(zoom + 0.2);
        } else if (event.key === "-") {
            applyZoom(zoom - 0.2);
        }
    };

    // Close on Escape
    useEffect(() => {
        const onKey = (event) => {
            if (event.key === "Escape" && !saving) onCancel();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onCancel, saving]);

    const handleSave = () => {
        const img = imageRef.current;
        if (!img || !natural || !viewport) return;

        const canvas = document.createElement("canvas");
        canvas.width = OUTPUT_SIZE;
        canvas.height = OUTPUT_SIZE;
        const context = canvas.getContext("2d");
        context.imageSmoothingQuality = "high";

        const sourceSize = viewport / scale;
        context.drawImage(
            img,
            -offset.x / scale,
            -offset.y / scale,
            sourceSize,
            sourceSize,
            0,
            0,
            OUTPUT_SIZE,
            OUTPUT_SIZE,
        );

        canvas.toBlob(
            (blob) => {
                if (!blob) {
                    setError("Couldn't prepare the photo. Try another image.");
                    return;
                }
                onSave(blob);
            },
            "image/jpeg",
            0.9,
        );
    };

    return (
        <div
            className={styles.overlay}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cropper-title"
            onClick={(event) => {
                if (event.target === event.currentTarget && !saving) onCancel();
            }}
        >
            <div className={styles.sheet}>
                <header className={styles.head}>
                    <h2 id="cropper-title">Adjust your photo</h2>
                    <p>Drag to position. Pinch, scroll or use the slider to zoom.</p>
                </header>

                {/* keyboard-operable crop area (arrow keys move, +/- zoom) */}
                <div
                    ref={viewportRef}
                    className={styles.viewport}
                    /* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */
                    tabIndex={0}
                    role="application"
                    aria-label="Photo crop area. Use arrow keys to move and plus or minus to zoom."
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onKeyDown={handleKeyDown}
                >
                    {src && (
                        <img
                            ref={imageRef}
                            src={src}
                            alt=""
                            draggable={false}
                            className={styles.image}
                            onLoad={(event) =>
                                setNatural({
                                    w: event.currentTarget.naturalWidth,
                                    h: event.currentTarget.naturalHeight,
                                })
                            }
                            onError={() => setError("This image couldn't be opened. Try a JPEG or PNG.")}
                            style={{
                                width: natural ? natural.w : undefined,
                                height: natural ? natural.h : undefined,
                                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                                opacity: natural ? 1 : 0,
                            }}
                        />
                    )}
                    <span className={styles.mask} aria-hidden="true" />
                </div>

                <label className={styles.zoom}>
                    <i className="bx bx-zoom-out" aria-hidden="true" />
                    <input
                        type="range"
                        min="1"
                        max={MAX_ZOOM}
                        step="0.01"
                        value={zoom}
                        onChange={(event) => applyZoom(Number(event.target.value))}
                        aria-label="Zoom"
                        disabled={!natural || saving}
                    />
                    <i className="bx bx-zoom-in" aria-hidden="true" />
                </label>

                {error && (
                    <p className={styles.error} role="alert">
                        {error}
                    </p>
                )}

                <div className={styles.actions}>
                    <button type="button" className={styles.cancel} onClick={onCancel} disabled={saving}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className={styles.save}
                        onClick={handleSave}
                        disabled={!natural || saving || Boolean(error)}
                    >
                        {saving ? "Saving…" : "Save photo"}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default PhotoCropper;
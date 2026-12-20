"use client";

import Link from "next/link";

import { useRef, useState } from "react";

export function EmptyWatchPlayer() {
  const playerRef = useRef<HTMLDivElement>(null);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);

  async function toggleFullscreen() {
    const element = playerRef.current;
    if (!element) return;

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await element.requestFullscreen();
      }
    } catch (error) {
      console.error("Fullscreen unavailable:", error);
    }
  }

  return (
    <section
      ref={playerRef}
      aria-label="Viewers Tube video player"
      className="vt-empty-player"
    >
      <div className="vt-empty-player-stage">
        <div className="vt-empty-player-message">
          <div className="vt-empty-player-play" aria-hidden="true">▶</div>
          <div>Viewers Tube Player</div>
          <p>Select a video from Viewers Tube to start watching.</p>
          <Link href="/#discover">Explore videos</Link>
        </div>
        <span className="vt-empty-player-time">00:00 / 00:00</span>
      </div>

      <div className="vt-empty-player-controls" aria-label="Player controls">
        <div className="vt-empty-player-control-group">
          <button type="button" disabled aria-label="Play">▶</button>
          <button type="button" disabled aria-label="Volume">◖</button>
          <span className="vt-empty-player-time">00:00</span>
        </div>
        <div className="vt-empty-player-control-group">
          <label>
            Quality
            <select disabled defaultValue="auto" aria-label="Quality">
              <option value="auto">Auto</option>
            </select>
          </label>
          <label>
            Speed
            <select disabled defaultValue="1" aria-label="Playback speed">
              <option value="1">Normal</option>
            </select>
          </label>
          <button
            type="button"
            aria-expanded={audioPanelOpen}
            onClick={() => setAudioPanelOpen(value => !value)}
          >
            Audio Studio
          </button>
          <button type="button" disabled>Theater</button>
          <button type="button" disabled>PiP</button>
          <button type="button" onClick={toggleFullscreen}>Fullscreen</button>
        </div>
      </div>

      {audioPanelOpen && (
        <div className="vt-empty-player-audio">
          <strong>Audio Studio</strong>
          <p>Audio controls become available when a video is playing.</p>
          <span>Equalizer · Stereo · Bass · Treble · Volume boost</span>
        </div>
      )}

      <style jsx>{`
        .vt-empty-player {
          width: 100%;
          overflow: hidden;
          border: 1px solid #293449;
          border-radius: 14px;
          background: #080b12;
          color: #f5f7fb;
          box-shadow: 0 14px 40px rgba(0,0,0,.24);
        }
        .vt-empty-player-stage {
          position: relative;
          display: grid;
          place-items: center;
          width: 100%;
          aspect-ratio: 16 / 9;
          min-height: 220px;
          background: radial-gradient(ellipse at center, #17243a 0%, #080b12 72%);
        }
        .vt-empty-player-message {
          padding: 24px;
          text-align: center;
        }
        .vt-empty-player-play {
          display: grid;
          place-items: center;
          width: 64px;
          height: 64px;
          margin: 0 auto 16px;
          border: 1px solid #6479c9;
          border-radius: 50%;
          background: #202f55;
          color: white;
          font-size: 24px;
        }
        .vt-empty-player-message h2 {
          margin: 0 0 8px;
          font-size: clamp(19px, 3vw, 27px);
        }
        .vt-empty-player-message p {
          margin: 0 0 16px;
          color: #aab6ca;
          font-size: 14px;
        }
        .vt-empty-player-message a {
          display: inline-block;
          padding: 9px 16px;
          border-radius: 8px;
          background: #344d91;
          color: white;
          text-decoration: none;
          font-size: 13px;
        }
        .vt-empty-player-time {
          color: #aab6ca;
          font-size: 12px;
          font-variant-numeric: tabular-nums;
        }
        .vt-empty-player-stage > .vt-empty-player-time {
          position: absolute;
          right: 14px;
          bottom: 12px;
        }
        .vt-empty-player-controls {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 14px;
          border-top: 1px solid #293449;
          background: #101725;
        }
        .vt-empty-player-control-group {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px;
        }
        .vt-empty-player-controls button,
        .vt-empty-player-controls select {
          min-height: 34px;
          padding: 6px 9px;
          border: 1px solid #354158;
          border-radius: 6px;
          background: #182337;
          color: #e8edf7;
          font-size: 12px;
        }
        .vt-empty-player-controls button:disabled,
        .vt-empty-player-controls select:disabled {
          cursor: not-allowed;
          opacity: .48;
        }
        .vt-empty-player-controls label {
          display: flex;
          align-items: center;
          gap: 5px;
          color: #aab6ca;
          font-size: 11px;
        }
        .vt-empty-player-audio {
          padding: 14px 16px;
          border-top: 1px solid #293449;
          background: #111b2b;
          font-size: 13px;
        }
        .vt-empty-player-audio p {
          margin: 7px 0;
          color: #aab6ca;
        }
        .vt-empty-player-audio span {
          color: #8796b0;
          font-size: 12px;
        }
        @media (max-width: 600px) {
          .vt-empty-player-controls {
            align-items: flex-start;
          }
          .vt-empty-player-control-group {
            width: 100%;
          }
          .vt-empty-player-controls button,
          .vt-empty-player-controls select {
            min-height: 40px;
          }
        }
      `}</style>
    </section>
  );
}

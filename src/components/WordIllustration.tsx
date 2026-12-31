import { useEffect, useId, useMemo, useState } from 'react';
import type { VocabWord } from '../types/vocab';
import { getWordVisualVariant, inferWordMotif, NO_PHOTO, type WordMotif } from '../lib/wordVisuals';
import { getWordScene } from '../lib/wordScenes';
import { cacheImage, readCachedImage } from '../lib/imageCache';
import { buildAutoWordImageUrl, fetchProtectedImage, needsImageAuth } from '../lib/wordImageApi';

const failedServerImages = new Set<string>();

const MAX_PHOTO_RETRIES = 4;
// The picture site refuses bursts of requests and asks to wait 10 seconds
const PHOTO_RETRY_DELAY_MS = 11_000;
const PHOTO_RETRY_SPACING_MS = 300;
let nextPhotoRetryAt = 0;

/** How long a refused picture waits. Pictures refused together come back one after another. */
function reservePhotoRetry(attempt: number): number {
  const now = Date.now();
  const at = Math.max(now + PHOTO_RETRY_DELAY_MS * (attempt + 1), nextPhotoRetryAt);
  nextPhotoRetryAt = at + PHOTO_RETRY_SPACING_MS;
  return at - now;
}

export interface WordIllustrationProps {
  word: Pick<
    VocabWord,
    'english' | 'turkish' | 'tags' | 'wordType' | 'imageUrl' | 'visualMotif'
  >;
  variant?: 'banner' | 'thumb';
  className?: string;
}

const INK = '#332820';
const SOFT_INK = '#6A5B4C';

function renderMotifArt(motif: WordMotif, primary: string, secondary: string) {
  switch (motif) {
    case 'food':
      return (
        <g stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="236" rx="108" ry="20" fill="#E3D7C3" opacity="0.7" stroke="none" />
          {/* Warm steaming bowl */}
          <path d="M168 186 C168 232 210 248 256 248 C302 248 344 232 344 186 Z" fill={primary} fillOpacity="0.22" />
          <path d="M168 186 C168 232 210 248 256 248 C302 248 344 232 344 186 Z" fill="none" />
          <ellipse cx="256" cy="186" rx="88" ry="18" fill="#F2E4CE" />
          <path d="M192 184 Q230 172 256 184 Q282 194 320 182" fill="none" stroke={secondary} strokeWidth="3" />
          {/* Bread & leaf garnish */}
          <path d="M220 162 Q240 132 270 144 Q290 154 294 176" fill={secondary} fillOpacity="0.35" />
          <path d="M242 150 Q254 134 268 152" fill="#1F6E4A" fillOpacity="0.35" />
          {/* Steam wisps */}
          <path d="M226 140 Q218 118 228 96 Q238 78 228 64" fill="none" stroke={SOFT_INK} strokeWidth="1.8" opacity="0.6" />
          <path d="M258 128 Q250 104 260 84 Q268 68 260 54" fill="none" stroke={SOFT_INK} strokeWidth="1.8" opacity="0.65" />
          <path d="M290 142 Q284 122 292 104" fill="none" stroke={SOFT_INK} strokeWidth="1.8" opacity="0.5" />
          {/* Spoon */}
          <path d="M320 156 L364 114" strokeWidth="3" />
          <ellipse cx="370" cy="108" rx="14" ry="8" transform="rotate(-40 370 108)" fill="#E9DEC9" />
        </g>
      );

    case 'animal':
      return (
        <g stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="240" rx="92" ry="14" fill="#DDD0BA" opacity="0.7" stroke="none" />
          {/* Graceful perched songbird */}
          <path d="M160 222 Q254 214 358 228" fill="none" stroke={SOFT_INK} strokeWidth="4" />
          <path d="M312 222 Q336 206 346 192" fill="none" stroke="#1F6E4A" strokeWidth="2" />
          <ellipse cx="348" cy="190" rx="11" ry="6" transform="rotate(-28 348 190)" fill="#1F6E4A" fillOpacity="0.4" />
          {/* Bird body */}
          <path d="M210 174 C216 132 258 118 286 128 C308 110 330 116 334 134 C342 138 352 140 356 142 C348 148 338 150 332 152 C328 190 292 212 246 206 L186 226 L196 198 Z" fill={primary} fillOpacity="0.28" />
          {/* Wing detail */}
          <path d="M226 170 Q262 146 300 166 Q266 194 226 184 Z" fill={secondary} fillOpacity="0.34" />
          <path d="M244 172 Q266 160 288 168" fill="none" strokeWidth="1.6" />
          {/* Legs */}
          <path d="M258 206 L256 220 M272 206 L274 220" strokeWidth="2" />
          {/* Eye */}
          <circle cx="322" cy="134" r="3" fill={INK} stroke="none" />
          {/* Floating leaf */}
          <path d="M168 112 Q188 94 198 112 Q180 124 168 112 Z" fill="#1F6E4A" fillOpacity="0.35" strokeWidth="1.6" />
        </g>
      );

    case 'color':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="240" rx="112" ry="15" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Artist palette */}
          <path d="M148 176 C146 112 218 82 288 96 C348 108 374 156 348 196 C332 220 292 212 276 200 C258 188 242 206 232 224 C216 246 150 228 148 176 Z" fill="#EFE6D5" />
          <ellipse cx="212" cy="204" rx="16" ry="12" fill="#F6F1E7" />
          {/* Vivid watercolor swatches */}
          <circle cx="196" cy="146" r="18" fill="#B8422C" fillOpacity="0.72" stroke="none" />
          <circle cx="242" cy="122" r="16" fill="#B47318" fillOpacity="0.78" stroke="none" />
          <circle cx="292" cy="126" r="16" fill="#1F6E4A" fillOpacity="0.74" stroke="none" />
          <circle cx="324" cy="160" r="15" fill="#4E6572" fillOpacity="0.76" stroke="none" />
          <circle cx="294" cy="188" r="11" fill="#C97B63" fillOpacity="0.65" stroke="none" />
          {/* Brush */}
          <path d="M266 238 L372 78" strokeWidth="4.5" stroke="#5C4433" />
          <path d="M366 86 Q380 62 396 58 Q390 78 376 92 Z" fill={primary} fillOpacity="0.85" strokeWidth="1.6" />
        </g>
      );

    case 'clothing':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="248" rx="84" ry="13" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Hanger */}
          <path d="M256 76 C256 62 272 60 272 74 C272 84 256 88 256 96" fill="none" strokeWidth="2.4" />
          <path d="M256 96 L186 130 L326 130 Z" fill="none" strokeWidth="2.2" />
          {/* Tailored shirt / coat */}
          <path d="M196 126 L232 108 Q256 124 280 108 L316 126 L346 168 L314 188 L296 162 L296 238 L216 238 L216 162 L198 188 L166 168 Z" fill={primary} fillOpacity="0.26" />
          <path d="M232 108 L256 144 L280 108" fill="none" strokeWidth="2" />
          <line x1="256" y1="144" x2="256" y2="238" strokeWidth="1.6" strokeDasharray="3 5" />
          <circle cx="256" cy="162" r="2.6" fill={secondary} stroke="none" />
          <circle cx="256" cy="186" r="2.6" fill={secondary} stroke="none" />
          <circle cx="256" cy="210" r="2.6" fill={secondary} stroke="none" />
          <rect x="270" y="168" width="16" height="18" rx="2" fill="none" strokeWidth="1.6" />
        </g>
      );

    case 'time':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="248" rx="76" ry="12" fill="#DDD0BA" opacity="0.7" stroke="none" />
          {/* Vintage hourglass */}
          <rect x="196" y="72" width="120" height="12" rx="4" fill="#B47318" fillOpacity="0.35" />
          <rect x="196" y="230" width="120" height="12" rx="4" fill="#B47318" fillOpacity="0.35" />
          <line x1="208" y1="84" x2="208" y2="230" strokeWidth="2.8" />
          <line x1="304" y1="84" x2="304" y2="230" strokeWidth="2.8" />
          <path d="M220 84 C220 132 248 148 256 157 C264 148 292 132 292 84 Z" fill="rgba(255,253,248,0.55)" />
          <path d="M220 230 C220 182 248 166 256 157 C264 166 292 182 292 230 Z" fill="rgba(255,253,248,0.55)" />
          {/* Amber sand */}
          <path d="M229 116 Q256 124 283 116 C278 136 262 146 256 154 C250 146 234 136 229 116 Z" fill={secondary} fillOpacity="0.65" stroke="none" />
          <path d="M225 228 Q256 184 287 228 Z" fill={secondary} fillOpacity="0.7" stroke="none" />
          <line x1="256" y1="156" x2="256" y2="202" stroke={secondary} strokeWidth="2" strokeDasharray="2 4" />
          {/* Minimal sun dial arcs */}
          <path d="M168 158 Q168 110 188 94" fill="none" stroke={SOFT_INK} strokeWidth="1.5" strokeDasharray="3 5" opacity="0.5" />
          <path d="M344 158 Q344 204 324 220" fill="none" stroke={SOFT_INK} strokeWidth="1.5" strokeDasharray="3 5" opacity="0.5" />
        </g>
      );

    case 'people':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="108" ry="14" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Left warm silhouette */}
          <circle cx="212" cy="126" r="24" fill={primary} fillOpacity="0.28" />
          <path d="M166 232 C168 184 190 162 212 162 C234 162 254 184 256 232 Z" fill={primary} fillOpacity="0.26" />
          {/* Right warm silhouette */}
          <circle cx="300" cy="130" r="23" fill={secondary} fillOpacity="0.28" />
          <path d="M258 232 C260 186 278 166 300 166 C322 166 342 186 344 232 Z" fill="#1F6E4A" fillOpacity="0.24" />
          {/* Connecting heart spark above */}
          <path d="M256 102 C256 90 238 86 238 98 C238 110 256 122 256 122 C256 122 274 110 274 98 C274 86 256 90 256 102 Z" fill="#B8422C" fillOpacity="0.72" strokeWidth="1.8" />
        </g>
      );

    case 'body':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="92" ry="14" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Botanical anatomical heart & pulse wave */}
          <path d="M256 116 C244 76 176 80 176 138 C176 188 230 218 256 240 C282 218 336 188 336 138 C336 80 268 76 256 116 Z" fill={primary} fillOpacity="0.26" />
          <path d="M148 160 L212 160 L228 130 L248 190 L268 116 L284 160 L364 160" fill="none" stroke={INK} strokeWidth="2.5" />
          {/* Delicate leaves */}
          <path d="M312 96 Q336 72 346 96 Q326 110 312 96 Z" fill="#1F6E4A" fillOpacity="0.38" strokeWidth="1.6" />
          <path d="M196 92 Q170 68 164 94 Q182 108 196 92 Z" fill="#1F6E4A" fillOpacity="0.32" strokeWidth="1.6" />
        </g>
      );

    case 'work':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="112" ry="14" fill="#DDD0BA" opacity="0.7" stroke="none" />
          {/* Vintage leather briefcase */}
          <path d="M222 106 L222 86 Q222 76 234 76 L278 76 Q290 76 290 86 L290 106" fill="none" strokeWidth="5" />
          <rect x="152" y="106" width="208" height="132" rx="16" fill={primary} fillOpacity="0.28" />
          <path d="M152 152 Q256 176 360 152" fill="none" strokeWidth="2.4" />
          <rect x="242" y="150" width="28" height="22" rx="4" fill={secondary} fillOpacity="0.82" />
          <line x1="176" y1="224" x2="336" y2="224" stroke={SOFT_INK} strokeWidth="1.5" strokeDasharray="3 5" />
        </g>
      );

    case 'motion':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="112" ry="12" fill="#DDD0BA" opacity="0.55" stroke="none" />
          {/* Kinetic swoosh ribbons & darting arrow */}
          <path d="M126 198 Q206 108 320 128 Q356 134 386 108" fill="none" stroke={primary} strokeWidth="12" opacity="0.26" />
          <path d="M140 218 Q214 148 310 156 Q348 160 374 134" fill="none" stroke={secondary} strokeWidth="6" opacity="0.32" />
          <path d="M148 188 Q228 118 358 116" fill="none" stroke={INK} strokeWidth="2.8" />
          <path d="M336 98 L368 116 L338 134" fill={primary} fillOpacity="0.45" />
          {/* Motion trail sparks */}
          <circle cx="176" cy="144" r="5" fill={secondary} fillOpacity="0.55" stroke="none" />
          <circle cx="218" cy="112" r="3.5" fill={primary} fillOpacity="0.5" stroke="none" />
          <path d="M132 162 L170 152 M154 214 L208 196" stroke={SOFT_INK} strokeWidth="1.8" strokeDasharray="4 6" />
        </g>
      );

    case 'home':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="116" ry="15" fill="#DDD0BA" opacity="0.7" stroke="none" />
          {/* Cozy cottage */}
          <path d="M174 146 L256 76 L338 146 Z" fill={primary} fillOpacity="0.42" />
          <rect x="300" y="88" width="20" height="36" fill="#C9B89F" />
          <path d="M310 82 Q302 64 316 52" fill="none" stroke={SOFT_INK} strokeWidth="2" opacity="0.5" />
          <rect x="188" y="146" width="136" height="92" fill="#EFE6D5" />
          <path d="M238 238 L238 186 Q256 174 274 186 L274 238 Z" fill={secondary} fillOpacity="0.42" />
          <rect x="202" y="168" width="24" height="24" rx="3" fill="#E8B85B" fillOpacity="0.55" />
          <rect x="286" y="168" width="24" height="24" rx="3" fill="#E8B85B" fillOpacity="0.55" />
          {/* Shrubs */}
          <circle cx="174" cy="226" r="18" fill="#1F6E4A" fillOpacity="0.38" />
          <circle cx="338" cy="226" r="16" fill="#1F6E4A" fillOpacity="0.34" />
        </g>
      );

    case 'nature':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="122" ry="14" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Rolling hills & sun */}
          <circle cx="316" cy="108" r="30" fill="#B47318" fillOpacity="0.35" stroke="none" />
          <path d="M126 226 Q192 146 270 198 Q330 158 386 226 Z" fill="#1F6E4A" fillOpacity="0.26" />
          {/* Graceful botanical tree */}
          <path d="M232 232 L232 162 M232 184 L214 166 M232 178 L250 162" strokeWidth="3.2" />
          <circle cx="232" cy="134" r="36" fill="#1F6E4A" fillOpacity="0.42" />
          <circle cx="206" cy="148" r="22" fill="#1F6E4A" fillOpacity="0.32" />
          <circle cx="256" cy="150" r="20" fill="#B47318" fillOpacity="0.25" />
        </g>
      );

    case 'speech':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="108" ry="12" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Layered dialogue bubbles */}
          <path d="M150 108 Q150 84 176 84 L296 84 Q322 84 322 108 L322 162 Q322 186 296 186 L218 186 L184 212 L188 186 L176 186 Q150 186 150 162 Z" fill={secondary} fillOpacity="0.24" />
          <path d="M242 156 Q242 140 260 140 L344 140 Q362 140 362 156 L362 198 Q362 214 344 214 L334 214 L340 236 L310 214 L260 214 Q242 214 242 198 Z" fill={primary} fillOpacity="0.26" />
          {/* Abstract calligraphic lines (no text!) */}
          <path d="M178 118 L286 118 M178 138 L256 138" stroke={SOFT_INK} strokeWidth="2.6" opacity="0.7" />
          <path d="M268 172 L336 172 M268 190 L312 190" stroke={INK} strokeWidth="2.4" opacity="0.75" />
        </g>
      );

    case 'contrast':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="92" ry="12" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Brass balance scale */}
          <line x1="256" y1="84" x2="256" y2="236" strokeWidth="3.2" />
          <path d="M216 238 L296 238 L284 226 L228 226 Z" fill={secondary} fillOpacity="0.45" />
          <line x1="164" y1="118" x2="348" y2="96" strokeWidth="3" />
          <circle cx="256" cy="106" r="7" fill={secondary} />
          {/* Left pan */}
          <path d="M168 118 L142 184 L194 184 Z" fill="none" strokeWidth="1.6" />
          <path d="M134 184 Q168 206 202 184 Z" fill={primary} fillOpacity="0.42" />
          {/* Right pan */}
          <path d="M344 96 L318 162 L370 162 Z" fill="none" strokeWidth="1.6" />
          <path d="M310 162 Q344 184 378 162 Z" fill="#1F6E4A" fillOpacity="0.42" />
          {/* Opposite dots */}
          <circle cx="168" cy="172" r="10" fill={primary} fillOpacity="0.7" stroke="none" />
          <circle cx="344" cy="150" r="10" fill="#1F6E4A" fillOpacity="0.7" stroke="none" />
        </g>
      );

    case 'gem':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="242" rx="92" ry="13" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Faceted editorial diamond/gem */}
          <polygon points="196,98 316,98 352,144 256,232 160,144" fill={primary} fillOpacity="0.28" />
          <polygon points="222,98 290,98 256,232" fill={secondary} fillOpacity="0.22" stroke="none" />
          <line x1="160" y1="144" x2="352" y2="144" strokeWidth="2" />
          <line x1="196" y1="98" x2="222" y2="144" strokeWidth="1.8" />
          <line x1="316" y1="98" x2="290" y2="144" strokeWidth="1.8" />
          <line x1="222" y1="144" x2="256" y2="232" strokeWidth="1.8" />
          <line x1="290" y1="144" x2="256" y2="232" strokeWidth="1.8" />
          {/* Sparkle rays */}
          <path d="M148 92 L152 106 L166 110 L152 114 L148 128 L144 114 L130 110 L144 106 Z" fill={secondary} fillOpacity="0.65" stroke="none" />
          <path d="M366 80 L369 90 L379 93 L369 96 L366 106 L363 96 L353 93 L363 90 Z" fill={primary} fillOpacity="0.55" stroke="none" />
        </g>
      );

    case 'path':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="116" ry="13" fill="#DDD0BA" opacity="0.55" stroke="none" />
          {/* Wooden signpost & winding joining road */}
          <path d="M138 232 Q232 192 256 172 Q284 192 374 232" fill="none" stroke={secondary} strokeWidth="18" opacity="0.22" />
          <path d="M256 172 L256 244" strokeWidth="3.2" stroke={SOFT_INK} />
          <path d="M196 108 L314 108 L334 128 L314 148 L196 148 Z" fill={primary} fillOpacity="0.32" />
          <path d="M316 154 L198 154 L178 174 L198 194 L316 194 Z" fill="#1F6E4A" fillOpacity="0.28" />
          <line x1="256" y1="84" x2="256" y2="108" strokeWidth="4" />
          <circle cx="256" cy="80" r="6" fill={secondary} />
        </g>
      );

    case 'emotion':
      return (
        <g stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          {/* Glowing sunset crescent & warm halo */}
          <circle cx="256" cy="158" r="78" fill={secondary} fillOpacity="0.18" stroke="none" />
          <circle cx="256" cy="158" r="50" fill={primary} fillOpacity="0.2" stroke="none" />
          <path d="M276 98 A62 62 0 1 0 302 200 A48 48 0 1 1 276 98 Z" fill={secondary} fillOpacity="0.55" />
          <path d="M168 214 Q256 194 344 214" fill="none" stroke={SOFT_INK} strokeWidth="1.8" opacity="0.6" />
          <path d="M192 230 Q256 218 320 230" fill="none" stroke={SOFT_INK} strokeWidth="1.5" opacity="0.45" />
          <circle cx="192" cy="108" r="3.5" fill={primary} stroke="none" />
          <circle cx="322" cy="126" r="4" fill={secondary} stroke="none" />
          <circle cx="304" cy="86" r="2.5" fill={INK} stroke="none" opacity="0.6" />
        </g>
      );

    case 'tech':
      return (
        <g stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="104" ry="13" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Interlocking vintage brass gears */}
          <g transform="translate(226 164)">
            <circle r="48" fill={secondary} fillOpacity="0.28" />
            <circle r="18" fill="#F6F1E7" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <rect
                key={a}
                x="-8"
                y="-60"
                width="16"
                height="16"
                rx="3"
                fill={secondary}
                fillOpacity="0.52"
                transform={`rotate(${a})`}
              />
            ))}
          </g>
          <g transform="translate(308 134)">
            <circle r="30" fill="#4E6572" fillOpacity="0.32" />
            <circle r="11" fill="#F6F1E7" />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <rect
                key={a}
                x="-6"
                y="-39"
                width="12"
                height="12"
                rx="2"
                fill="#4E6572"
                fillOpacity="0.5"
                transform={`rotate(${a})`}
              />
            ))}
          </g>
        </g>
      );

    case 'travel':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          {/* Calm water & vintage sailboat */}
          <path d="M136 226 Q196 212 256 226 Q316 240 376 226" fill="none" stroke="#4E6572" strokeWidth="2.6" opacity="0.6" />
          <path d="M168 242 Q256 232 344 242" fill="none" stroke="#4E6572" strokeWidth="1.8" opacity="0.4" />
          <path d="M174 196 L338 196 L310 226 L202 226 Z" fill={primary} fillOpacity="0.38" />
          <line x1="252" y1="84" x2="252" y2="196" strokeWidth="3" />
          <path d="M252 88 L328 184 L252 184 Z" fill="#EFE6D5" />
          <path d="M244 108 L192 184 L244 184 Z" fill={secondary} fillOpacity="0.36" />
          <path d="M252 84 L280 94 L252 104 Z" fill={primary} fillOpacity="0.7" />
        </g>
      );

    case 'science':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="96" ry="12" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Glass chemistry flask */}
          <path d="M234 90 L278 90 L278 136 L326 218 Q332 234 314 234 L198 234 Q180 234 186 218 L234 136 Z" fill="#EFE6D5" fillOpacity="0.65" />
          <path d="M204 188 L308 188 L324 218 Q329 232 312 232 L200 232 Q183 232 188 218 Z" fill="#1F6E4A" fillOpacity="0.42" stroke="none" />
          <rect x="226" y="78" width="60" height="12" rx="4" fill={secondary} fillOpacity="0.55" />
          {/* Rising bubbles */}
          <circle cx="242" cy="176" r="7" fill="#1F6E4A" fillOpacity="0.38" />
          <circle cx="268" cy="158" r="5" fill={secondary} fillOpacity="0.55" />
          <circle cx="252" cy="126" r="6" fill="#1F6E4A" fillOpacity="0.32" />
          <circle cx="264" cy="60" r="8" fill={secondary} fillOpacity="0.45" />
        </g>
      );

    case 'art':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="248" rx="96" ry="12" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Wooden easel & frame */}
          <line x1="202" y1="242" x2="246" y2="80" strokeWidth="3.5" />
          <line x1="310" y1="242" x2="266" y2="80" strokeWidth="3.5" />
          <rect x="184" y="102" width="144" height="106" rx="6" fill="#FFFDF8" />
          <path d="M196 196 Q226 146 258 174 Q282 142 316 196 Z" fill="#1F6E4A" fillOpacity="0.35" stroke="none" />
          <circle cx="286" cy="136" r="16" fill={secondary} fillOpacity="0.5" stroke="none" />
          <path d="M184 196 L328 196" strokeWidth="2.2" />
        </g>
      );

    case 'conflict':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="248" rx="88" ry="12" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Editorial shield & laurel */}
          <path d="M256 76 L326 102 L316 172 C310 206 286 226 256 240 C226 226 202 206 196 172 L186 102 Z" fill={primary} fillOpacity="0.28" />
          <path d="M256 96 L306 114 L298 166 C294 192 276 208 256 220 C236 208 218 192 214 166 L206 114 Z" fill="none" strokeWidth="1.8" />
          <line x1="256" y1="96" x2="256" y2="220" strokeWidth="2" />
          <line x1="208" y1="154" x2="304" y2="154" strokeWidth="2" />
        </g>
      );

    case 'growth':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="112" ry="12" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Ascending steps & sprout */}
          <rect x="164" y="206" width="52" height="32" rx="4" fill={secondary} fillOpacity="0.25" />
          <rect x="224" y="172" width="52" height="66" rx="4" fill={secondary} fillOpacity="0.38" />
          <rect x="284" y="132" width="52" height="106" rx="4" fill="#1F6E4A" fillOpacity="0.34" />
          <path d="M180 184 L244 148 L310 92" fill="none" stroke={primary} strokeWidth="3" />
          <path d="M292 90 L312 90 L310 110" fill="none" stroke={primary} strokeWidth="3" />
          {/* Small sprout on peak */}
          <path d="M310 132 L310 104" strokeWidth="2" stroke="#1F6E4A" />
          <path d="M310 116 Q328 106 326 122 Q314 128 310 116 Z" fill="#1F6E4A" fillOpacity="0.55" strokeWidth="1.5" />
        </g>
      );

    case 'mind':
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="246" rx="88" ry="12" fill="#DDD0BA" opacity="0.6" stroke="none" />
          {/* Glowing editorial lightbulb / prism of thought */}
          <circle cx="256" cy="140" r="64" fill={secondary} fillOpacity="0.16" stroke="none" />
          <path d="M222 162 C202 138 212 92 256 92 C300 92 310 138 290 162 C280 174 276 188 276 198 L236 198 C236 188 232 174 222 162 Z" fill={secondary} fillOpacity="0.36" />
          <path d="M244 198 L244 156 Q256 142 268 156 L268 198" fill="none" strokeWidth="1.8" />
          <rect x="236" y="202" width="40" height="10" rx="3" fill="#C9B89F" />
          <rect x="240" y="216" width="32" height="10" rx="3" fill="#C9B89F" />
          {/* Light rays */}
          <path d="M256 58 L256 76 M192 84 L204 98 M320 84 L308 98 M172 138 L190 138 M340 138 L322 138" stroke={secondary} strokeWidth="2.4" />
        </g>
      );

    case 'book':
    default:
      return (
        <g stroke={INK} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <ellipse cx="256" cy="244" rx="116" ry="14" fill="#DDD0BA" opacity="0.65" stroke="none" />
          {/* Open vintage notebook & quill */}
          <path d="M256 112 Q212 98 154 112 L154 224 Q212 212 256 226 Z" fill="#FFFDF8" />
          <path d="M256 112 Q300 98 358 112 L358 224 Q300 212 256 226 Z" fill="#F5EEE2" />
          <path d="M174 136 L236 132 M174 156 L234 152 M174 176 L224 172" stroke={SOFT_INK} strokeWidth="2" opacity="0.5" />
          <path d="M276 134 L336 138 M276 154 L334 158 M276 174 L322 178" stroke={SOFT_INK} strokeWidth="2" opacity="0.5" />
          {/* Bookmark ribbon */}
          <path d="M256 112 L256 244 L244 234 L232 244 L232 222" fill={primary} fillOpacity="0.58" strokeWidth="1.6" />
          {/* Feather quill */}
          <path d="M286 196 Q326 126 364 68 Q352 124 302 184 Z" fill={secondary} fillOpacity="0.4" />
          <line x1="274" y1="212" x2="356" y2="76" strokeWidth="2" />
        </g>
      );
  }
}

const SCENE_SIZES = [172, 138, 108, 84];

/** Big symbols that recall the word, for words no photo can show */
function renderSceneArt(symbols: string[]) {
  const size = SCENE_SIZES[Math.min(symbols.length, SCENE_SIZES.length) - 1];
  const step = size * 1.24;
  const startX = 256 - ((symbols.length - 1) * step) / 2;
  return (
    <g fontSize={size} textAnchor="middle" fill={INK}>
      <ellipse cx="256" cy={160 + size * 0.56} rx={(symbols.length * step) / 2} ry="12" fill="#CDBD9F" opacity="0.5" />
      {symbols.map((symbol, index) => (
        <text key={index} x={startX + index * step} y={160 + size * 0.35}>
          {symbol}
        </text>
      ))}
    </g>
  );
}

export function WordIllustration({
  word,
  variant = 'banner',
  className = '',
}: WordIllustrationProps) {
  const uid = useId().replace(/:/g, '');
  const [imgError, setImgError] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [retries, setRetries] = useState(0);

  const tagsKey = (word.tags ?? []).slice(0, 3).join(',');

  const resolvedSrc = useMemo(() => {
    if (word.imageUrl === NO_PHOTO) return null;
    if (word.imageUrl) return word.imageUrl;
    const autoUrl = buildAutoWordImageUrl({
      english: word.english,
      wordType: word.wordType,
      tags: word.tags,
      visualMotif: word.visualMotif,
    });
    if (!autoUrl) return null;
    if (failedServerImages.has(autoUrl)) return null;
    return autoUrl;
  }, [word.imageUrl, word.english, word.wordType, tagsKey, word.visualMotif]);

  const [savedCopy, setSavedCopy] = useState<{ src: string; objectUrl: string } | null>(null);

  useEffect(() => {
    setImgError(false);
    setImgLoaded(false);
    setRetries(0);
  }, [resolvedSrc]);

  // Without a connection the picture comes from the copy saved when it was last seen
  useEffect(() => {
    const isProtected = Boolean(resolvedSrc) && needsImageAuth(resolvedSrc!);
    if (!resolvedSrc || (!imgError && !isProtected)) return;
    const abort = new AbortController();
    let objectUrl: string | null = null;
    let cancelled = false;
    const load = isProtected ? fetchProtectedImage(resolvedSrc, abort.signal) : readCachedImage(resolvedSrc);
    void load.then((blob) => {
      if (!blob || cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setSavedCopy({ src: resolvedSrc, objectUrl });
    });
    return () => {
      cancelled = true;
      abort.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setSavedCopy(null);
    };
  }, [imgError, resolvedSrc]);

  const savedSrc = savedCopy?.src === resolvedSrc ? savedCopy?.objectUrl : undefined;

  const canRetry =
    imgError && !savedSrc && retries < MAX_PHOTO_RETRIES && /^https:/i.test(word.imageUrl ?? '');
  useEffect(() => {
    if (!canRetry) return;
    const timer = window.setTimeout(() => {
      setRetries((count) => count + 1);
      setImgError(false);
    }, reservePhotoRetry(retries));
    return () => window.clearTimeout(timer);
  }, [canRetry, retries]);

  // A protected picture has no address an <img> could load by itself
  const showImg =
    Boolean(resolvedSrc) && (Boolean(savedSrc) || (!imgError && !needsImageAuth(resolvedSrc!)));

  const wrapperClass =
    variant === 'banner'
      ? `relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border/80 bg-surface-elevated ${className}`
      : `relative h-14 w-20 shrink-0 overflow-hidden rounded-lg border border-border/80 bg-surface-elevated ${className}`;

  const scene = getWordScene(word.english);
  const { palette, variant: seedVar, tilt } = getWordVisualVariant(word.english);
  const bgId = `bg-${uid}`;
  const washAId = `wa-${uid}`;
  const washBId = `wb-${uid}`;
  const blurId = `bl-${uid}`;
  const paperId = `pp-${uid}`;

  return (
    <div className={wrapperClass} aria-hidden={!showImg}>
      {/* Handcrafted watercolor SVG rendered immediately as seamless placeholder & fallback */}
      <svg
        viewBox="0 0 512 320"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className={
          variant === 'banner'
            ? 'h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.03]'
            : 'h-full w-full'
        }
      >
        <defs>
          <radialGradient id={bgId} cx="50%" cy="46%" r="76%">
            <stop offset="0%" stopColor="#FCF9F2" />
            <stop offset="65%" stopColor="#F6EFE2" />
            <stop offset="100%" stopColor="#E9DEC9" />
          </radialGradient>
          <radialGradient id={washAId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={palette.washA} />
            <stop offset="65%" stopColor={palette.washB} />
            <stop offset="100%" stopColor="rgba(246,241,231,0)" />
          </radialGradient>
          <radialGradient id={washBId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={palette.washB} />
            <stop offset="100%" stopColor="rgba(246,241,231,0)" />
          </radialGradient>
          <filter id={blurId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="14" />
          </filter>
          <filter id={paperId} x="0%" y="0%" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" result="noise" />
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.25  0 0 0 0.045 0"
            />
          </filter>
        </defs>

        {/* Cold-press cream parchment base */}
        <rect width="512" height="320" fill={`url(#${bgId})`} />

        {/* Feathered watercolor pigment pools (bakery/lantern style) */}
        <g filter={`url(#${blurId})`}>
          <ellipse
            cx={seedVar % 2 === 0 ? 186 : 326}
            cy={seedVar < 2 ? 128 : 184}
            rx="148"
            ry="88"
            fill={`url(#${washAId})`}
          />
          <ellipse
            cx={seedVar % 2 === 0 ? 332 : 178}
            cy={seedVar < 2 ? 196 : 124}
            rx="136"
            ry="82"
            fill={`url(#${washBId})`}
          />
          <ellipse cx="256" cy="242" rx="164" ry="34" fill="rgba(166, 146, 118, 0.20)" />
        </g>

        {/* Storybook botanical framing & stone-wash accents on banners */}
        {variant === 'banner' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            {/* Soft horizon/stone ground strokes */}
            <path
              d="M92 252 Q180 244 256 250 Q334 256 422 246"
              fill="none"
              stroke="#9C8A73"
              strokeWidth="1.6"
              opacity="0.34"
            />
            <path
              d="M126 266 Q220 260 386 266"
              fill="none"
              stroke="#9C8A73"
              strokeWidth="1.2"
              strokeDasharray="10 8"
              opacity="0.28"
            />

            {/* Left botanical olive/ivy sprig */}
            <g opacity="0.52">
              <path d="M26 286 Q56 260 84 226" fill="none" stroke={SOFT_INK} strokeWidth="1.4" />
              <ellipse cx="48" cy="256" rx="9" ry="4.5" transform="rotate(-38 48 256)" fill="#1F6E4A" fillOpacity="0.35" stroke={SOFT_INK} strokeWidth="1" />
              <ellipse cx="64" cy="240" rx="8" ry="4" transform="rotate(24 64 240)" fill="#1F6E4A" fillOpacity="0.32" stroke={SOFT_INK} strokeWidth="1" />
              <ellipse cx="76" cy="224" rx="7" ry="3.5" transform="rotate(-25 76 224)" fill="#B47318" fillOpacity="0.38" stroke={SOFT_INK} strokeWidth="1" />
            </g>

            {/* Right botanical autumn/fern sprig */}
            <g opacity="0.52">
              <path d="M486 34 Q456 60 428 94" fill="none" stroke={SOFT_INK} strokeWidth="1.4" />
              <ellipse cx="464" cy="64" rx="9" ry="4.5" transform="rotate(-38 464 64)" fill="#1F6E4A" fillOpacity="0.32" stroke={SOFT_INK} strokeWidth="1" />
              <ellipse cx="448" cy="80" rx="8" ry="4" transform="rotate(24 448 80)" fill="#B47318" fillOpacity="0.36" stroke={SOFT_INK} strokeWidth="1" />
              <ellipse cx="436" cy="96" rx="7" ry="3.5" transform="rotate(-25 436 96)" fill="#B8422C" fillOpacity="0.32" stroke={SOFT_INK} strokeWidth="1" />
            </g>

            {/* Subtle watercolor paint flecks */}
            <circle cx="96" cy="78" r="2.4" fill={palette.secondary} opacity="0.35" />
            <circle cx="110" cy="66" r="1.4" fill={palette.primary} opacity="0.3" />
            <circle cx="416" cy="238" r="2.4" fill={palette.primary} opacity="0.35" />
            <circle cx="402" cy="250" r="1.4" fill={palette.secondary} opacity="0.3" />
          </g>
        )}

        {/* Centered poetic motif vignette */}
        <g transform={`rotate(${tilt} 256 160)`}>
          {scene
            ? renderSceneArt(scene)
            : renderMotifArt(inferWordMotif(word), palette.primary, palette.secondary)}
        </g>

        {/* Subtle cold-press paper tooth overlay */}
        <rect width="512" height="320" filter={`url(#${paperId})`} opacity="0.85" />
      </svg>

      {showImg && resolvedSrc && (
        <>
          <img
            key={savedSrc ?? resolvedSrc}
            src={savedSrc ?? resolvedSrc}
            alt={word.english}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => {
              setImgLoaded(true);
              if (!savedSrc) void cacheImage(resolvedSrc);
            }}
            onError={() => {
              if (savedSrc) {
                setSavedCopy(null);
                return;
              }
              if (!word.imageUrl) {
                failedServerImages.add(resolvedSrc);
              }
              setImgLoaded(false);
              setImgError(true);
            }}
            className={
              variant === 'banner'
                ? `absolute inset-0 h-full w-full object-cover transition-all duration-300 ease-out group-hover:scale-[1.03] ${
                    imgLoaded ? 'opacity-100' : 'opacity-0'
                  }`
                : `absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                    imgLoaded ? 'opacity-100' : 'opacity-0'
                  }`
            }
          />
          {imgLoaded && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-t from-ink/12 via-transparent to-transparent ring-1 ring-inset ring-ink/10"
            />
          )}
        </>
      )}
    </div>
  );
}

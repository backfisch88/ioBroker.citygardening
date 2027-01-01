/**
 * Views of the tiles. Plain functions of their props, without hooks, context or MUI: the devices app hands its plugins
 * React through a global and the plugin's own JSX runtime may come from another copy. Colours that depend on the theme
 * come from `currentColor` and transparency, so the views fit a light and a dark theme.
 *
 * The views fill their parent, which is a flex container, and scale with it: the root is a size container.
 */
import type React from 'react';
import { COLORS } from './data';

const ELLIPSIS: React.CSSProperties = {
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 0,
    maxWidth: '100%',
};

export function Scaling(props: { style: React.CSSProperties; children: React.ReactNode }): React.JSX.Element {
    return (
        <div style={{ flex: '1 1 auto', alignSelf: 'stretch', minWidth: 0, minHeight: 0, containerType: 'size' }}>
            <div style={{ width: '100%', height: '100%', display: 'flex', lineHeight: 1.25, ...props.style }}>
                {props.children}
            </div>
        </div>
    );
}

export function Line(props: {
    size: string;
    color?: string;
    faded?: boolean;
    bold?: boolean;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <div
            style={{
                ...ELLIPSIS,
                fontSize: props.size,
                color: props.color,
                opacity: props.faded ? 0.65 : 1,
                fontWeight: props.bold ? 600 : 400,
            }}
        >
            {props.children}
        </div>
    );
}

export function ZoneIcon(props: { size: string; color?: string }): React.JSX.Element {
    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke={props.color || 'currentColor'}
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ width: props.size, height: props.size, flex: 'none' }}
            aria-hidden="true"
        >
            <path d="M12 21v-9" />
            <path d="M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zM12 11c0-4 2-7 7-7 0 4-2 7-7 7z" />
        </svg>
    );
}

const BARREL = 'M8 6h40c5 18 5 42 0 60H8C3 48 3 24 8 6z';

export function Barrel(props: { percent: number | null; height: string; id: string }): React.JSX.Element {
    const level = 66 - (Math.max(0, Math.min(100, props.percent || 0)) / 100) * 60;
    const clip = `cgBarrel${props.id.replace(/\W/g, '')}`;
    return (
        <svg
            viewBox="0 0 56 72"
            style={{ height: props.height, aspectRatio: '56 / 72', flex: 'none' }}
            aria-hidden="true"
        >
            <clipPath id={clip}>
                <path d={BARREL} />
            </clipPath>
            <rect
                x="0"
                y={level}
                width="56"
                height="72"
                fill={COLORS.water}
                clipPath={`url(#${clip})`}
            />
            <path
                d={BARREL}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
            />
            <path
                d="M5 24h46M5 48h46"
                stroke="currentColor"
                strokeWidth="1.5"
                opacity=".45"
            />
        </svg>
    );
}

/** Label and value, used in the dialogs */
export function Rows(props: { rows: [string, string | null][] }): React.JSX.Element {
    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 16px' }}>
            {props.rows
                .filter(row => row[1])
                .map(([label, value]) => (
                    <div
                        key={label}
                        style={{ display: 'contents' }}
                    >
                        <div style={{ opacity: 0.65 }}>{label}</div>
                        <div>{value}</div>
                    </div>
                ))}
        </div>
    );
}

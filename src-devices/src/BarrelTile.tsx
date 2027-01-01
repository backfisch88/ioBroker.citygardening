/**
 * The rain barrel as a tile in the devices app: fill level, how long the water lasts and the most important warning.
 * A click opens a dialog with everything.
 */
import type React from 'react';
import type { ConfigItemPanel, ConfigItemTabs } from '@iobroker/dm-utils';

import BaseTile, { instanceItem, translate } from './BaseTile';
import { barrelNotes, formatNumber, formatStart, type Summary } from './data';
import { Barrel, Line, Rows, Scaling } from './views';

export default class CitygardeningBarrel extends BaseTile {
    static override getConfigSchema(): { name: string; schema: ConfigItemPanel | ConfigItemTabs } {
        return {
            name: 'CitygardeningBarrel',
            schema: { type: 'panel', items: { instance: instanceItem } } as ConfigItemPanel,
        };
    }

    protected getHint(): string {
        return this.state.data ? '' : 'No data';
    }

    protected getTitle(): string {
        return this.props.settings.name || translate('Rain barrel');
    }

    protected isTileActive(): boolean {
        const { data } = this.state;
        return !!data && (data.raining || data.refilling);
    }

    /** "76 %", without a known capacity "45 L" */
    private level(data: Summary): string {
        if (data.percent !== null) {
            return `${data.percent} %`;
        }
        return data.liters === null
            ? translate('Level unknown')
            : `${formatNumber(data.liters, this.props.stateContext.isFloatComma)} L`;
    }

    private lasts(data: Summary): string {
        if (data.daysLeft === null) {
            return '';
        }
        // with only a few days left the decimal matters
        const days = data.daysLeft < 3 ? data.daysLeft : Math.floor(data.daysLeft);
        return translate('Lasts').replace('{n}', formatNumber(days, this.props.stateContext.isFloatComma));
    }

    /** The most important warning, else how long the water lasts */
    private note(data: Summary): { text: string; color?: string } {
        return barrelNotes(data, translate)[0] || { text: this.lasts(data) || translate('All fine') };
    }

    private getBarrel(height: string): React.JSX.Element {
        return (
            <Barrel
                percent={this.state.data!.percent}
                height={height}
                id={String(this.props.widget.id)}
            />
        );
    }

    protected renderSmall(): React.JSX.Element {
        const data = this.state.data!;
        const note = this.note(data);
        return (
            <Scaling style={{ flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '3cqh' }}>
                {this.getBarrel('48cqmin')}
                <Line
                    size="17cqmin"
                    bold
                >
                    {this.level(data)}
                </Line>
                <Line
                    size="10cqmin"
                    color={note.color}
                >
                    {note.text}
                </Line>
            </Scaling>
        );
    }

    protected renderBar(): React.JSX.Element {
        const data = this.state.data!;
        const note = this.note(data);
        return (
            <Scaling style={{ alignItems: 'center', gap: '4cqw' }}>
                {this.getBarrel('80cqh')}
                <div style={{ minWidth: 0, flex: 1 }}>
                    <Line
                        size="30cqh"
                        bold
                    >
                        {this.getTitle()} · {this.level(data)}
                    </Line>
                    <Line
                        size="24cqh"
                        color={note.color}
                    >
                        {note.text}
                    </Line>
                </div>
            </Scaling>
        );
    }

    protected renderLarge(): React.JSX.Element {
        const data = this.state.data!;
        const notes = barrelNotes(data, translate).slice(0, 2);
        return (
            <Scaling style={{ alignItems: 'center', gap: '5cqw' }}>
                {this.getBarrel('78cqh')}
                <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '2cqh' }}>
                    <Line
                        size="12cqh"
                        faded
                    >
                        {this.getTitle()}
                    </Line>
                    <Line
                        size="24cqh"
                        bold
                    >
                        {this.level(data)}
                    </Line>
                    <Line
                        size="11cqh"
                        faded
                    >
                        {this.lasts(data)}
                    </Line>
                    {notes.map(note => (
                        <Line
                            key={note.text}
                            size="12cqh"
                            color={note.color}
                        >
                            {note.text}
                        </Line>
                    ))}
                </div>
            </Scaling>
        );
    }

    protected renderDetails(): React.JSX.Element {
        const data = this.state.data!;
        const { isFloatComma } = this.props.stateContext;
        const liters = (value: number): string => `${formatNumber(value, isFloatComma)} L`;
        return (
            <>
                <Rows
                    rows={[
                        ['Status', data.status],
                        [
                            translate('Rain barrel'),
                            data.percent === null || data.liters === null
                                ? this.level(data)
                                : `${this.level(data)} (${liters(data.liters)})`,
                        ],
                        [translate('Used today'), liters(data.today)],
                        [translate('Next'), data.next ? formatStart(data.next, translate, isFloatComma) : null],
                    ]}
                />
                <div style={{ marginTop: 12 }}>
                    {[
                        this.lasts(data),
                        data.rainExpected >= 1
                            ? translate('Rain expected').replace('{n}', String(data.rainExpected))
                            : '',
                    ]
                        .filter(Boolean)
                        .map(text => (
                            <div key={text}>{text}</div>
                        ))}
                    {barrelNotes(data, translate).map(note => (
                        <div
                            key={note.text}
                            style={{ color: note.color }}
                        >
                            {note.text}
                        </div>
                    ))}
                </div>
            </>
        );
    }
}

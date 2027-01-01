/**
 * A watering zone as a tile in the devices app.
 *
 * 1x1 shows status and next start, 2x½ the same as a bar, 2x1 adds the last watering and a button that starts the
 * test run of 60 seconds or stops the zone. A click opens a dialog with everything.
 */
import { MuiMaterial } from '@iobroker/dm-widgets';
import type React from 'react';
import type { ConfigItemPanel, ConfigItemTabs } from '@iobroker/dm-utils';

import BaseTile, { instanceItem, translate } from './BaseTile';
import { formatNumber, formatStart, zoneState, type ZoneInfo } from './data';
import { Line, Rows, Scaling, ZoneIcon } from './views';

const Button: React.ComponentType<any> = MuiMaterial?.Button;

export default class CitygardeningZone extends BaseTile {
    static override getConfigSchema(): { name: string; schema: ConfigItemPanel | ConfigItemTabs } {
        return {
            name: 'CitygardeningZone',
            schema: {
                type: 'panel',
                items: {
                    instance: instanceItem,
                    // The chosen instance answers with its zones, see `getDeviceOptions` in main.js
                    zone: {
                        type: 'selectSendTo',
                        command: 'getDeviceOptions',
                        instance: '${data.instance}',
                        alsoDependsOn: ['instance'],
                        label: 'citygardening_Zone',
                        help: 'citygardening_Zone help',
                        xs: 12,
                    },
                },
            } as ConfigItemPanel,
        };
    }

    private getZone(): ZoneInfo | undefined {
        const id = this.props.settings.zone?.split('.zones.')[1];
        return this.state.data?.zones.find(zone => zone.id === id);
    }

    protected getHint(): string {
        if (!this.props.settings.zone) {
            return 'Choose a zone';
        }
        if (!this.state.data) {
            return 'No data';
        }
        return this.getZone() ? '' : 'Choose a zone';
    }

    protected getTitle(): string {
        return this.props.settings.name || this.getZone()?.name || translate('Zone');
    }

    protected isTileActive(): boolean {
        const zone = this.getZone();
        return !!zone && (zone.running || zone.waiting);
    }

    /** "Next: today 16:03" */
    private next(zone: ZoneInfo): string {
        const { isFloatComma } = this.props.stateContext;
        return `${translate('Next')}: ${formatStart(zone.next, translate, isFloatComma)}`;
    }

    private last(zone: ZoneInfo): string {
        const { isFloatComma } = this.props.stateContext;
        return `${translate('Last')}: ${formatStart(zone.lastRun, translate, isFloatComma)}`;
    }

    private renderButton(zone: ZoneInfo, action: 'start' | 'testRun' | 'stop', word: string): React.JSX.Element {
        return (
            <Button
                size="small"
                variant={action === 'testRun' ? 'outlined' : 'contained'}
                color={action === 'stop' ? 'error' : 'primary'}
                onClick={(event: React.MouseEvent) => {
                    event.stopPropagation();
                    this.press(`${this.getInstance()}.zones.${zone.id}.${action}`);
                }}
            >
                {translate(word)}
            </Button>
        );
    }

    protected renderSmall(): React.JSX.Element {
        const zone = this.getZone()!;
        const state = zoneState(zone, this.state.data!, translate);
        return (
            <Scaling style={{ flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '3cqh' }}>
                <ZoneIcon
                    size="34cqmin"
                    color={state.color}
                />
                <Line
                    size="13cqmin"
                    bold
                >
                    {this.getTitle()}
                </Line>
                <Line
                    size="12cqmin"
                    color={state.color}
                >
                    {state.text}
                </Line>
                <Line
                    size="10cqmin"
                    faded
                >
                    {formatStart(zone.next, translate, this.props.stateContext.isFloatComma)}
                </Line>
            </Scaling>
        );
    }

    protected renderBar(): React.JSX.Element {
        const zone = this.getZone()!;
        const state = zoneState(zone, this.state.data!, translate);
        return (
            <Scaling style={{ alignItems: 'center', gap: '4cqw' }}>
                <ZoneIcon
                    size="70cqh"
                    color={state.color}
                />
                <div style={{ minWidth: 0, flex: 1 }}>
                    <Line
                        size="30cqh"
                        bold
                    >
                        {this.getTitle()}
                    </Line>
                    <Line
                        size="24cqh"
                        color={state.color}
                    >
                        {state.text}
                        <span style={{ opacity: 0.65 }}>
                            {' · '}
                            {formatStart(zone.next, translate, this.props.stateContext.isFloatComma)}
                        </span>
                    </Line>
                </div>
            </Scaling>
        );
    }

    protected renderLarge(): React.JSX.Element {
        const zone = this.getZone()!;
        const state = zoneState(zone, this.state.data!, translate);
        const busy = zone.running || zone.waiting;
        return (
            <Scaling style={{ alignItems: 'center', gap: '4cqw' }}>
                <ZoneIcon
                    size="52cqh"
                    color={state.color}
                />
                <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '2cqh' }}>
                    <Line
                        size="14cqh"
                        bold
                    >
                        {this.getTitle()}
                    </Line>
                    <Line
                        size="13cqh"
                        color={state.color}
                    >
                        {state.text}
                    </Line>
                    <Line
                        size="11cqh"
                        faded
                    >
                        {this.next(zone)}
                    </Line>
                    <Line
                        size="11cqh"
                        faded
                    >
                        {this.last(zone)}
                    </Line>
                    <div>{this.renderButton(zone, busy ? 'stop' : 'testRun', busy ? 'Stop' : 'Test')}</div>
                </div>
            </Scaling>
        );
    }

    protected renderDetails(): React.JSX.Element {
        const zone = this.getZone()!;
        const data = this.state.data!;
        const { isFloatComma } = this.props.stateContext;
        const start = (value: string): string => formatStart(value, translate, isFloatComma);
        return (
            <Rows
                rows={[
                    ['Status', zoneState(zone, data, translate).text],
                    [translate('Next'), start(zone.next)],
                    [translate('Last'), start(zone.lastRun)],
                    [translate('Last decision'), zone.lastResult ? start(zone.lastResult) : null],
                    [translate('Used today'), `${formatNumber(zone.today, isFloatComma)} L`],
                    [translate('Soil moisture'), zone.moisture === null ? null : `${zone.moisture} %`],
                ]}
            />
        );
    }

    protected override renderButtons(): React.JSX.Element | null {
        const zone = this.getZone();
        if (!zone) {
            return null;
        }
        if (zone.running || zone.waiting) {
            return this.renderButton(zone, 'stop', 'Stop');
        }
        return (
            <>
                {this.renderButton(zone, 'testRun', 'Test')}
                {this.renderButton(zone, 'start', 'Water')}
            </>
        );
    }
}

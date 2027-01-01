/**
 * What both tiles share: the instance, its `status.summary`, the frame of the devices app and the dialog.
 */
import WidgetGeneric, {
    AdapterReact,
    MuiMaterial,
    MuiIcons,
    getTileStyles,
    isNeumorphicTheme,
    type CustomWidgetPlugin,
    type WidgetGenericProps,
    type WidgetGenericState,
} from '@iobroker/dm-widgets';
import type React from 'react';
import type { BoxProps, DialogProps, IconButtonProps, Theme } from '@mui/material';

import { parseSummary, type Summary } from './data';
import en from './i18n/en.json';
import { Line } from './views';

// React and MUI of the host, so there is only one instance of each
const Box: React.ComponentType<BoxProps> = MuiMaterial?.Box;
const Dialog: React.ComponentType<DialogProps> = MuiMaterial?.Dialog;
const DialogTitle: React.ComponentType<any> = MuiMaterial?.DialogTitle;
const DialogContent: React.ComponentType<any> = MuiMaterial?.DialogContent;
const DialogActions: React.ComponentType<any> = MuiMaterial?.DialogActions;
const IconButton: React.ComponentType<IconButtonProps> = MuiMaterial?.IconButton;
const CloseIcon: React.ComponentType<any> = MuiIcons?.Close;

export interface TileSettings extends CustomWidgetPlugin {
    /** `citygardening.0` */
    instance?: string;
    /** Object ID of a zone: `citygardening.0.zones.tomatoes` */
    zone?: string;
}

export interface TileState extends WidgetGenericState {
    data: Summary | null;
    dialogOpen: boolean;
}

/** The word in the language of the devices app, in English if the app doesn't know it */
export function translate(word: string): string {
    const key = `citygardening_${word}`;
    const text: string = AdapterReact?.I18n ? AdapterReact.I18n.t(key) : key;
    return text === key ? (en as Record<string, string>)[key] || word : text;
}

export const instanceItem = {
    type: 'instance',
    adapter: 'citygardening',
    label: 'citygardening_Instance',
    default: 'citygardening.0',
    // "None" would ask an instance with an empty name
    allowDeactivate: false,
    xs: 12,
} as const;

export default abstract class BaseTile extends WidgetGeneric<TileState, TileSettings> {
    private subscribedId = '';

    constructor(props: WidgetGenericProps<TileSettings>) {
        super(props);
        this.state = { ...this.state, data: null, dialogOpen: false };
    }

    /** `citygardening.0` */
    protected getInstance(): string {
        return this.props.settings.zone?.split('.zones.')[0] || this.props.settings.instance || 'citygardening.0';
    }

    componentDidMount(): void {
        super.componentDidMount?.();
        this.subscribe();
    }

    componentDidUpdate(prevProps: Readonly<WidgetGenericProps<TileSettings>>, prevState: Readonly<TileState>): void {
        super.componentDidUpdate?.(prevProps, prevState);
        if (`${this.getInstance()}.status.summary` !== this.subscribedId) {
            this.unsubscribe();
            this.setState({ data: null });
            this.subscribe();
        }
    }

    componentWillUnmount(): void {
        super.componentWillUnmount?.();
        this.unsubscribe();
    }

    private onSummary = (_id: string, state: ioBroker.State): void => {
        this.setState({ data: parseSummary(state?.val) });
    };

    private subscribe(): void {
        this.subscribedId = `${this.getInstance()}.status.summary`;
        this.props.stateContext.getState(this.subscribedId, this.onSummary);
    }

    private unsubscribe(): void {
        this.props.stateContext.removeState(this.subscribedId, this.onSummary);
    }

    /** Presses a button state of the adapter */
    protected press(id: string): void {
        this.props.stateContext
            .getSocket()
            .setState(id, true)
            .catch((error: Error) => console.error(`Cannot write ${id}: ${error.message}`));
    }

    private openDialog = (): void => this.setState({ dialogOpen: true });

    /** The tile's frame in the style of the devices app */
    private renderFrame(
        outer: (theme: Theme) => React.CSSProperties,
        inner: React.CSSProperties,
        content: React.JSX.Element,
    ): React.JSX.Element {
        const indicators = this.renderIndicators(this.renderSettingsButton());
        return (
            <Box
                id={String(this.props.widget.id)}
                className={this.getWidgetClass()}
                sx={theme => outer(theme)}
            >
                <Box
                    onClick={this.openDialog}
                    sx={theme => ({
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '100%',
                        overflow: 'hidden',
                        position: 'relative',
                        cursor: 'pointer',
                        ...(getTileStyles(theme, this.isTileActive(), this.getAccentColor()) as React.CSSProperties),
                        ...inner,
                        padding: isNeumorphicTheme(theme) ? 'max(10px, 6cqi)' : 'max(12px, 7cqi)',
                    })}
                >
                    {indicators}
                    {this.getHint() ? (
                        <Line
                            size="13px"
                            faded
                        >
                            <span style={{ whiteSpace: 'normal' }}>{translate(this.getHint())}</span>
                        </Line>
                    ) : (
                        content
                    )}
                </Box>
            </Box>
        );
    }

    /** Word to show instead of the content, or '' */
    protected abstract getHint(): string;
    protected abstract getTitle(): string;
    protected abstract renderSmall(): React.JSX.Element;
    protected abstract renderBar(): React.JSX.Element;
    protected abstract renderLarge(): React.JSX.Element;
    protected abstract renderDetails(): React.JSX.Element;
    protected renderButtons(): React.JSX.Element | null {
        return null;
    }

    renderCompact(): React.JSX.Element {
        return this.renderFrame(
            theme => WidgetGeneric.getStyleCompact(theme),
            { aspectRatio: '1' },
            this.getHint() ? <div /> : this.renderSmall(),
        );
    }

    /** 2x½: a thin bar */
    renderWide(): React.JSX.Element {
        return this.renderFrame(
            theme => ({ ...WidgetGeneric.getStyleWide(theme), height: 80 }),
            { height: '100%', paddingTop: 0, paddingBottom: 0 },
            this.getHint() ? <div /> : this.renderBar(),
        );
    }

    /** 2x1 */
    renderWideTall(): React.JSX.Element {
        return this.renderFrame(
            theme => WidgetGeneric.getStyleWideTall(theme),
            { aspectRatio: '2' },
            this.getHint() ? <div /> : this.renderLarge(),
        );
    }

    private renderDialog(): React.JSX.Element | null {
        if (!this.state.dialogOpen) {
            return null;
        }
        const close = (): void => this.setState({ dialogOpen: false });
        const buttons = this.getHint() ? null : this.renderButtons();
        return (
            <Dialog
                open
                onClose={close}
                maxWidth="xs"
                fullWidth
            >
                <DialogTitle sx={{ pr: 6 }}>{this.getTitle()}</DialogTitle>
                <IconButton
                    onClick={close}
                    sx={{ position: 'absolute', top: 8, right: 8 }}
                >
                    <CloseIcon />
                </IconButton>
                <DialogContent>{this.getHint() ? translate(this.getHint()) : this.renderDetails()}</DialogContent>
                {buttons ? <DialogActions>{buttons}</DialogActions> : null}
            </Dialog>
        );
    }

    render(): React.JSX.Element {
        return (
            <>
                {super.render()}
                {this.renderDialog()}
            </>
        );
    }
}

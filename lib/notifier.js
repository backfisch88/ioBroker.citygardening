'use strict';

/**
 * Builds the message for a messenger adapter.
 *
 * @param {{ instance: string; recipient: string; command: string; template: string }} target - Settings
 * @param {{ title: string; text: string; type: 'info' | 'warn' }} message - Message
 * @returns {{ command: string; payload: any }} Arguments for sendTo
 */
function buildMessage(target, message) {
    const { recipient, command, template } = target;
    if (template) {
        const values = { ...message, recipient };
        const escaped = template.replace(/\{\{(\w+)\}\}/g, (_, key) =>
            JSON.stringify(String(values[key] ?? '')).slice(1, -1),
        );
        return { command, payload: JSON.parse(escaped) };
    }
    const { title, text, type } = message;
    switch (target.instance.replace(/\.\d+$/, '')) {
        case 'telegram':
            return { command, payload: { text, ...(recipient ? { user: recipient } : {}) } };
        case 'pushover':
            return {
                command,
                payload: {
                    title,
                    message: text,
                    priority: type === 'warn' ? 1 : 0,
                    ...(recipient ? { device: recipient } : {}),
                },
            };
        case 'email':
            return { command, payload: { subject: title, text, ...(recipient ? { to: recipient } : {}) } };
        case 'whatsapp-cmb':
        case 'signal-cmb':
            return { command, payload: { text, ...(recipient ? { phone: recipient } : {}) } };
        default:
            return { command, payload: { title, text, message: text, ...(recipient ? { user: recipient } : {}) } };
    }
}

module.exports = { buildMessage };

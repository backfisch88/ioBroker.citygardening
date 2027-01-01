/* global $, vis, systemDictionary */
'use strict';

$.extend(true, systemDictionary, {
    showZones: { en: 'Show zones', de: 'Zonen anzeigen' },
    showControls: { en: 'Show buttons', de: 'Tasten anzeigen' },
    dark: { en: 'Dark', de: 'Dunkel' },
    group_view: { en: 'View', de: 'Ansicht' },
});

vis.binds.citygardening = {
    texts: {
        en: {
            noData: 'Select the state status.summary of Citygardening',
            days: 'lasts about {n} days',
            rain: 'rain brings about {n} L',
            today: 'Today {n} L',
            next: 'Next: {n}',
            start: 'Water',
            stop: 'Stop',
            left: '{n} left',
            waiting: 'Waiting',
            moisture: 'Soil {n} %',
            unknown: 'Level unknown',
            day0: 'today',
            day1: 'tomorrow',
        },
        de: {
            noData: 'Datenpunkt status.summary von Citygardening auswählen',
            days: 'reicht etwa {n} Tage',
            rain: 'Regen bringt etwa {n} L',
            today: 'Heute {n} L',
            next: 'Nächster Start: {n}',
            start: 'Gießen',
            stop: 'Stopp',
            left: 'noch {n}',
            waiting: 'Wartet',
            moisture: 'Boden {n} %',
            unknown: 'Füllstand unbekannt',
            day0: 'heute',
            day1: 'morgen',
        },
    },

    text: function (key, value) {
        var language = vis.language === 'de' ? 'de' : 'en';
        var shown = typeof value === 'number' && language === 'de' ? String(value).replace('.', ',') : value;
        return this.texts[language][key].replace('{n}', shown === undefined ? '' : shown);
    },

    create: function (wid, data) {
        var $widget = $('#' + wid);
        if (!$widget.length) {
            setTimeout(function () {
                vis.binds.citygardening.create(wid, data);
            }, 100);
            return;
        }
        var oid = data.attr ? data.attr('oid') : data.oid;
        var update = function () {
            vis.binds.citygardening.render($widget, data, oid, oid ? vis.states.attr(oid + '.val') : null);
        };
        $widget.off('click.citygardening').on('click.citygardening', '.cg-button', function () {
            if (vis.editMode) {
                return;
            }
            var base = oid.replace(/\.status\.summary$/, '');
            var action = $(this).hasClass('cg-stop') ? 'stop' : 'start';
            vis.setValue(base + '.zones.' + $(this).attr('data-zone') + '.' + action, true);
        });
        update();
        if (oid) {
            vis.states.bind(oid + '.val', update);
            $widget.data('bound', [oid + '.val']);
            $widget.data('bindHandler', update);
        }
    },

    duration: function (seconds) {
        var s = Math.max(0, Math.round(seconds));
        return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
    },

    /** "2027-01-01 16:03" becomes "today 16:03" */
    start: function (text) {
        var match = /^(\d{4})-(\d\d)-(\d\d)(.*)$/.exec(text);
        if (!match) {
            return text;
        }
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        var day = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        var distance = Math.round((day - today) / 86400000);
        if (distance === 0 || distance === 1) {
            return this.text('day' + distance) + match[4];
        }
        return (vis.language === 'de' ? match[3] + '.' + match[2] + '.' : match[2] + '/' + match[3]) + match[4];
    },

    barrel: function (percent) {
        var level = 66 - (Math.max(0, Math.min(100, percent || 0)) / 100) * 60;
        return (
            '<svg class="cg-barrel" viewBox="0 0 56 72" aria-hidden="true">' +
            '<clipPath id="cgClip"><path d="M8 6h40c5 18 5 42 0 60H8C3 48 3 24 8 6z"/></clipPath>' +
            '<rect x="0" y="' + level + '" width="56" height="72" fill="var(--cg-water)" clip-path="url(#cgClip)"/>' +
            '<path d="M8 6h40c5 18 5 42 0 60H8C3 48 3 24 8 6z" fill="none" stroke="var(--cg-text)" stroke-width="2.5"/>' +
            '<path d="M5 24h46M5 48h46" stroke="var(--cg-text)" stroke-width="1.5" opacity=".45"/></svg>'
        );
    },

    render: function ($widget, data, oid, value) {
        var self = this;
        var option = function (name, fallback) {
            var v = data.attr ? data.attr(name) : data[name];
            return v === undefined || v === null || v === '' ? fallback : v === true || v === 'true';
        };
        var info = null;
        try {
            info = typeof value === 'string' ? JSON.parse(value) : value;
        } catch (e) {
            info = null;
        }
        $widget.toggleClass('cg-dark', option('dark', false));
        var $body = $widget.find('.vis-widget-body').empty();
        if (!info || !info.zones) {
            $body.append($('<div class="cg-quiet"></div>').text(this.text('noData')));
            return;
        }
        var title = (data.attr ? data.attr('title') : data.title) || 'Citygardening';
        var $head = $('<div class="cg-head"></div>').append(this.barrel(info.percent));
        var $text = $('<div></div>').appendTo($head);
        $('<div class="cg-title"></div>').text(title).appendTo($text);
        var level = info.percent !== null ? info.percent + ' %' : info.liters !== null ? info.liters + ' L' : '';
        if (level) {
            $('<div class="cg-level"></div>').text(level).appendTo($text);
            var details = [];
            if (info.percent !== null) {
                details.push(this.text('today', info.today));
            }
            if (info.daysLeft !== null) {
                details.push(this.text('days', info.daysLeft));
            }
            if (info.rainExpected >= 1) {
                details.push(this.text('rain', info.rainExpected));
            }
            $('<div class="cg-quiet"></div>').text(details.join(', ')).appendTo($text);
        } else {
            $('<div class="cg-quiet"></div>').text(this.text('unknown')).appendTo($text);
        }
        $body.append($head, $('<div class="cg-status"></div>').text(info.status));
        if (!option('showZones', true)) {
            if (info.next) {
                $('<div class="cg-quiet"></div>').text(this.text('next', this.start(info.next))).appendTo($body);
            }
            return;
        }
        var $zones = $('<div class="cg-zones"></div>').appendTo($body);
        info.zones.forEach(function (zone) {
            var $zone = $('<div class="cg-zone"></div>').appendTo($zones);
            var $info = $('<div class="cg-zone-text"></div>').appendTo($zone);
            $('<div class="cg-zone-name"></div>').text(zone.name).appendTo($info);
            var line = zone.running
                ? self.text('left', self.duration(zone.remaining))
                : zone.waiting
                  ? self.text('waiting')
                  : zone.next
                    ? self.text('next', self.start(zone.next))
                    : self.text('today', zone.today);
            if (zone.moisture !== null) {
                line += ', ' + self.text('moisture', zone.moisture);
            }
            $('<div class="cg-quiet"></div>').text(line).appendTo($info);
            if (option('showControls', true)) {
                var busy = zone.running || zone.waiting;
                $('<button type="button" class="cg-button"></button>')
                    .toggleClass('cg-stop', busy)
                    .attr('data-zone', zone.id)
                    .attr('aria-label', self.text(busy ? 'stop' : 'start') + ' ' + zone.name)
                    .text(self.text(busy ? 'stop' : 'start'))
                    .appendTo($zone);
            }
        });
    },
};

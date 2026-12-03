/**
 * Client half of the llm-concurrency-limit bundle: mounts the Remote
 * contribution and registers the plugin's Settings section.
 *
 * The compiled artifact is the browser entry: it registers a lazy factory
 * into the host module table; React and the plugin's own modules come from
 * that table through the factory's `require`.
 */
window.__ModuleLoader__.load({
    id: '@local/llm-concurrency-limit',
    factory(require) {
        const React = require('react');
        const { TYPERT_REMOTE } = require('./lib/remote-spec.js');
        const { createLimitsPage } = require('./lib/client/page.js');
        const en = require('./locale/client.json');
        const LimitsPage = createLimitsPage(React);
        return {
            inject: ['remote', 'slots', 'locale'],
            apply(ctx) {
                ctx.effect(async () => {
                    const unmount = await ctx.remote.$mount(TYPERT_REMOTE);
                    const unregisterLocale = ctx.locale.register('llm-concurrency-limit', { en });
                    const t = ctx.locale.bind('llm-concurrency-limit');
                    const eject = ctx.slots.inject('settings.section', () => ctx.slots.register({
                        name: 'settings.section',
                        id: 'llm-concurrency-limit',
                        order: 60,
                        label: () => t('section-title'),
                    }, () => React.createElement(LimitsPage, { t, remote: ctx.remote.llmConcurrency })));
                    return () => {
                        eject();
                        unregisterLocale();
                        void unmount();
                    };
                }, 'llm-concurrency-limit-client');
            },
        };
    },
});
export {};

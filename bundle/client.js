/**
 * Client half of the llm-concurrency-limit bundle: mounts the Remote
 * contribution and registers the plugin's Settings section.
 */

window.__ModuleLoader__.load({
  id: '@local/llm-concurrency-limit',
  factory(require) {
    const React = require('react')
    const { TYPERT_REMOTE } = require('./lib/remote-spec.js')
    const { createLimitsPage } = require('./lib/client/page.js')
    const en = require('./locale/client.json')

    const LimitsPage = createLimitsPage(React)

    return {
      inject: ['remote', 'slots', 'locale', 'settings'],
      apply(ctx) {
        ctx.effect('llm-concurrency-limit-client', async () => {
          const unmount = await ctx.remote.$mount(TYPERT_REMOTE)
          const unregisterLocale = ctx.locale.register('llm-concurrency-limit', { en })
          const t = ctx.locale.bind('llm-concurrency-limit')
          const eject = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: 'llm-concurrency-limit',
            order: 60,
            label: () => t('section-title'),
          }, () => React.createElement(LimitsPage, { t, remote: ctx.remote })))
          return () => {
            eject()
            unregisterLocale()
            void unmount()
          }
        })
      },
    };
  },
});

/**
 * Client half of the llm-concurrency-limit bundle: mounts the Remote
 * contribution and registers the plugin's Settings section.
 *
 * The compiled artifact is the browser entry: it registers a lazy factory
 * into the host module table; React and the plugin's own modules come from
 * that table through the factory's `require`.
 */
export {};

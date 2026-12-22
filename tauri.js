// TauriTavern uses the ST events for foreground chat, including for providers
// which do not accept OpenAI controls. Never inject into those requests.
export function tauriObserveOnly(data) {
    const source = data?.chat_completion_source;
    return !!source && (!['custom','openai','vertexai','openrouter'].includes(source) ||
        (source === 'custom' && !!data.custom_api_format && data.custom_api_format !== 'openai_compat'));
}

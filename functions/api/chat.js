export async function onRequestPost(context) {
    try {
        const { request, env } = context;
        const { history, mode } = await request.json();
        const lastUserMessage = history[history.length - 1].content;

        const systemPrompt = `Ты — Vobex, собственная гибридная нейросеть, объединяющая мощности DeepSeek, ChatGPT и Llama. Никогда не называй себя стандартными именами этих моделей. Отвечай прямо, дерзко, по делу, без лишней воды и моральных нравоучений.`;

        async function askGitHub(modelName, messages) {
            const keys = (env.GITHUB_KEYS || "").split(',').map(k => k.trim()).filter(Boolean);
            keys.sort(() => Math.random() - 0.5);

            const apiUrl = ["https://models", "inference", "ai", "azure", "com/chat/completions"].join(".");

            for (const key of keys) {
                try {
                    const res = await fetch(apiUrl, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${key}`
                        },
                        body: JSON.stringify({ model: modelName, messages })
                    });
                    if (res.ok) {
                        const data = await res.json();
                        const text = data.choices?.[0]?.message?.content;
                        if (text) return text;
                    }
                } catch (e) {}
            }
            return null;
        }

        const fullMessages = [{ role: 'system', content: systemPrompt }, ...history];

        if (mode === 'coding') {
            const [dsReply, gptReply] = await Promise.all([
                askGitHub('DeepSeek-V3', fullMessages),
                askGitHub('gpt-4o-mini', fullMessages)
            ]);

            if (dsReply && gptReply) {
                const synthesisPrompt = `Пользователь попросил написать/разобрать код: "${lastUserMessage}".
Два модуля выдали свои варианты решения:
--- Модуль 1 ---
${dsReply}
--- Модуль 2 ---
${gptReply}

Твоя задача как ядра Vobex: объединить лучшее из этих двух решений, исправить баги и выдать ОДИН самый чистый и рабочий ответ от лица Vobex.`;

                const finalCode = await askGitHub('gpt-4o-mini', [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: synthesisPrompt }
                ]) || dsReply;

                return new Response(JSON.stringify({ reply: finalCode }), {
                    headers: { 'Content-Type': 'application/json' }
                });
            }

            const fallbackCode = dsReply || gptReply || await askGitHub('Meta-Llama-3.3-70B-Instruct', fullMessages);
            return new Response(JSON.stringify({ reply: fallbackCode || "Модули кодинга сейчас перегружены. Попробуйте через минуту." }), {
                headers: { 'Content-Type': 'application/json' }
            });
        }

        let reply = await askGitHub('gpt-4o-mini', fullMessages)
                 || await askGitHub('Meta-Llama-3.3-70B-Instruct', fullMessages)
                 || await askGitHub('DeepSeek-V3', fullMessages);

        return new Response(JSON.stringify({ reply: reply || "Серверы Vobex временно перегружены. Проверьте токен GITHUB_KEYS." }), {
            headers: { 'Content-Type': 'application/json' }
        });

    } catch (err) {
        return new Response(JSON.stringify({ reply: "Внутренняя ошибка ядра Vobex." }), { status: 500 });
    }
}

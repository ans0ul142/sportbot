Deno.serve(async (req) => {
  try {
    const payload = await req.json()
    const tx = payload.record

    if (!tx || tx.status !== 'pending') {
      return new Response('Ignoré', { status: 200 })
    }

    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const chatId = Deno.env.get('TELEGRAM_ADMIN_CHAT_ID')

    if (!botToken || !chatId) {
      return new Response(
        JSON.stringify({ error: 'Secrets TELEGRAM_BOT_TOKEN ou TELEGRAM_ADMIN_CHAT_ID manquants' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      )
    }

    const adminUrl = 'https://' + 'sportbot-ai.vercel.app/admin'
    const text = [
      '🔔 Nouveau paiement Sportbot en attente',
      '',
      `• Formule : ${tx.plan_id === 'monthly' ? 'Mensuel (7 500 FCFA)' : 'Hebdo (2 250 FCFA)'}`,
      `• Montant : ${tx.amount_fcfa} FCFA`,
      `• Opérateur : ${String(tx.payment_method || tx.provider || '').toUpperCase()}`,
      `• Référence SMS : ${tx.provider_tx_id || tx.reference}`,
      '',
      `👉 Valider ici : ${adminUrl}`,
    ].join('\n')

    const telegramEndpoint = 'https://' + 'api.telegram.org/bot' + botToken + '/sendMessage'

    const tgRes = await fetch(telegramEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
      }),
    })

    const tgData = await tgRes.json()
    return new Response(JSON.stringify(tgData), {
      status: tgRes.ok ? 200 : 400,
      headers: { 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    )
  }
})

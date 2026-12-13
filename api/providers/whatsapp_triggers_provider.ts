import logger from '@adonisjs/core/services/logger'
import { processWhatsAppTriggers, triggerSenderConfig } from '#services/whatsapp_triggers'

export default class WhatsAppTriggersProvider {
  private timer?: ReturnType<typeof setInterval>
  private running?: Promise<void>

  ready() {
    if (!triggerSenderConfig()) return
    this.timer = setInterval(() => {
      if (this.running) return
      this.running = processWhatsAppTriggers()
        .catch(() => logger.error('Falha ao processar os gatilhos de WhatsApp'))
        .finally(() => {
          this.running = undefined
        })
    }, 2_000).unref()
  }

  async shutdown() {
    clearInterval(this.timer)
    await this.running
  }
}

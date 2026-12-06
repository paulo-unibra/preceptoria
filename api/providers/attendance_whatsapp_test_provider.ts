import logger from '@adonisjs/core/services/logger'
import {
  attendanceWhatsAppTestConfig,
  sendNextAttendanceWhatsAppTest,
} from '#services/attendance_whatsapp_test'

export default class AttendanceWhatsAppTestProvider {
  private timer?: ReturnType<typeof setInterval>
  private sending?: Promise<void>

  ready() {
    if (!attendanceWhatsAppTestConfig()) return
    this.timer = setInterval(() => {
      if (this.sending) return
      this.sending = sendNextAttendanceWhatsAppTest()
        .catch(() => logger.error('Falha ao processar a fila do WhatsApp de teste'))
        .finally(() => {
          this.sending = undefined
        })
    }, 7_000).unref()
  }

  async shutdown() {
    clearInterval(this.timer)
    await this.sending
  }
}

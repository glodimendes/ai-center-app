export interface MailText {
  to: string
  subject: string
  body: string
}

export interface MailDraft extends MailText {
  source?: 'Chat'
  createdAt?: string
  id: string
  account: string
}

export type MailAction = 'send' | 'save'

export interface MailApproval extends MailDraft {
  action: MailAction
  ticket: string
}

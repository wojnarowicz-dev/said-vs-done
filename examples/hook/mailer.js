// Witness for the reply promise: a transport that can actually send.
import nodemailer from 'nodemailer';

export async function reply(address, body) {
  const transport = nodemailer.createTransport({ host: 'smtp.example.test' });
  return transport.sendMail({ to: address, subject: 'Re: your report', text: body });
}

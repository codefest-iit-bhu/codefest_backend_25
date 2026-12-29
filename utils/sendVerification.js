import nodemailer from "nodemailer";
import { Verification } from "../models/verification.js";

export function generateOTP() {
  const otp = Math.floor(100000 + Math.random() * 900000);
  return otp;
}

export const sendVerification = async (
  to,
  otp,
  name,
  password,
  referralCode,
  res
) => {
  try {
    const {
      SES_SMTP_HOST = "email-smtp.ap-south-1.amazonaws.com",
      SES_SMTP_USERNAME,
      SES_SMTP_PASSWORD,
      SES_SENDER_EMAIL,
      SES_SENDER_NAME,
    } = process.env;
    if (!SES_SMTP_USERNAME || !SES_SMTP_PASSWORD || !SES_SENDER_EMAIL) {
      throw new Error("Missing Amazon SES SMTP credentials or sender email");
    }

    const transporter = nodemailer.createTransport({
      host: SES_SMTP_HOST,
      port: 587,
      secure: false,
      requireTLS: true,
      auth: { user: SES_SMTP_USERNAME, pass: SES_SMTP_PASSWORD },
    });

    const image_url =
      "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTP63mBXmRPHkCh88H6n2upFPU-8ibISHho3A&s";

    const html = `
      <html lang="en">
      <body>
        <table align="center" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td align="center">
              <img src="${image_url}" width="70px" alt="Sloth">
            </td>
          </tr>
          <tr>
            <td align="center">
              <h2>Email Verification</h2>
            </td>
          </tr>
          <tr>
            <td align="center">
              <table align="center" width="500" height="300" cellpadding="0" cellspacing="0"
                style="border-radius: 10px; border: 1px solid rgb(195, 193, 193); padding: 30px;">
                <tr>
                  <td align="center">
                    <p>
                      To activate your email, please use the given OTP. Don't share with anyone :)
                    </p>
                  </td>
                </tr>
                <tr>
                  <td align="center">
                    <span
                      style="text-align: center; background-color: rgb(201, 201, 201); border-radius: 2px; height: 40px; padding: 10px; margin: 10px; font-weight: bold; margin: 10px">
                      ${otp}</span>
                  </td>
                </tr>
                <tr>
                  <td align="center">
                    <p>If you don't use this OTP within 1 hour, it will expire.</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    await transporter.sendMail({
      from: {
        name: SES_SENDER_NAME || "Codefest'26",
        address: SES_SENDER_EMAIL,
      },
      to: { name, address: to },
      subject: "Email Verification - Codefest'26",
      html,
    });

    await Verification.findOneAndUpdate(
      { email: to },
      {
        $set: {
          name,
          email: to,
          code: otp,
          password,
          expiry: new Date(Date.now() + 60 * 60 * 1000),
          ...(referralCode ? { referralCode } : {}),
        },
        ...(referralCode ? {} : { $unset: { referralCode: 1 } }),
      },
      { upsert: true }
    );

    res.status(200).json({
      status: "success",
      message: "Email sent for verification",
    });
  } catch (error) {
    console.error("Error sending email:", error);

    res.status(500).json({
      status: "error",
      message: "Failed to send verification email. Please try again.",
      ...(process.env.NODE_ENV === "development" && {
        error: error.message,
      }),
    });
  }
};

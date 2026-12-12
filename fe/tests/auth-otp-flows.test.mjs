import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'

test('Patient authentication UI wires real REGISTER, RESET_PASSWORD, and CHANGE_PASSWORD Email OTP flows without bypass or fake states', async () => {
    const [authServiceSrc, registerSrc, loginSrc, profileSrc] = await Promise.all([
        readFile(new URL('../src/services/user/AuthService.js', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/RegisterPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/LoginPage.jsx', import.meta.url), 'utf8'),
        readFile(new URL('../src/pages/user/PatientProfilePage.jsx', import.meta.url), 'utf8'),
    ])

    assert.ok(authServiceSrc.includes('/api/v1/auth/register'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/register/resend-otp'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/verify-otp'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/change-password/request-otp'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/change-password/confirm'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/forgot-password/request-otp'))
    assert.ok(authServiceSrc.includes('/api/v1/auth/forgot-password/reset'))
    assert.ok(!authServiceSrc.includes('/register-patient'))

    assert.ok(!registerSrc.includes('/register-patient'), 'RegisterPage must not bypass OTP via /register-patient')
    assert.ok(registerSrc.includes('authService.register'))
    assert.ok(registerSrc.includes('authService.verifyOtp'))
    assert.ok(registerSrc.includes('authService.resendRegisterOtp'))
    assert.ok(registerSrc.includes("setStep('otp')"))

    assert.ok(loginSrc.includes('authService.requestForgotPasswordOtp'))
    assert.ok(loginSrc.includes('authService.resetForgotPassword'))
    assert.ok(!loginSrc.includes('xuất trình CCCD tại quầy'), 'LoginPage must use real Forgot Password OTP flow')

    assert.ok(profileSrc.includes('authService.requestChangePasswordOtp'))
    assert.ok(profileSrc.includes('authService.confirmChangePassword'))
    assert.ok(profileSrc.includes('logoutUserAsync'))
})

import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import { signInAdmin } from '../lib/admin-data.js'
import { getSupabaseClient } from '../lib/supabase.js'

function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signInAdmin(await getSupabaseClient(), email, password)
      window.location.assign('admin.html')
    } catch (cause) {
      setError(cause.message || 'Đăng nhập thất bại.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Section className="page-content login-layout" padding={0}>
      <section className="login-intro">
        <Text color="accent" type="label">
          My Personal Cloud
        </Text>
        <Heading level={1} textWrap="balance">
          Không gian riêng, dành cho những điều quý giá.
        </Heading>
        <Text as="p" color="secondary">
          Đăng nhập vào khu vực quản trị để sắp xếp album và lưu giữ những
          khoảnh khắc của bạn.
        </Text>
        <Button
          href="index.html"
          label="← Trở về trang chủ"
          variant="ghost"
        />
      </section>
      <form className="login-form" onSubmit={submit}>
        <Text color="accent" type="label">
          Khu vực quản trị
        </Text>
        <Heading level={2}>Chào mừng trở lại</Heading>
        <Text as="p" color="secondary">
          Đăng nhập bằng tài khoản quản trị của bạn.
        </Text>
        <TextInput
          autoComplete="username"
          isRequired
          label="Email"
          onChange={setEmail}
          placeholder="you@example.com"
          type="email"
          value={email}
        />
        <TextInput
          autoComplete="current-password"
          isRequired
          label="Mật khẩu"
          onChange={setPassword}
          placeholder="Nhập mật khẩu"
          type="password"
          value={password}
        />
        {error ? (
          <Text as="p" color="primary" role="alert">
            {error}
          </Text>
        ) : null}
        <Button
          isLoading={loading}
          label="Đăng nhập"
          type="submit"
          variant="primary"
        />
        <Text as="p" color="secondary">
          Chỉ tài khoản đã được cấp quyền quản trị mới có thể tiếp tục.
        </Text>
      </form>
    </Section>
  )
}

export default LoginPage

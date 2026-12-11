import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'

function LoadState({ message, onRetry, isError = false, isLoading = false }) {
  return (
    <section
      aria-live="polite"
      className={`load-state${isError ? ' load-state-error' : ''}`}
      role={isError ? 'alert' : 'status'}
    >
      <Text as="p" color={isError ? 'primary' : 'secondary'}>
        {message}
      </Text>
      {onRetry ? (
        <Button
          label="Thử lại"
          onClick={onRetry}
          isLoading={isLoading}
          variant="secondary"
        />
      ) : null}
    </section>
  )
}

export default LoadState

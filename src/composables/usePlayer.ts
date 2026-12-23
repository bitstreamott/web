import { ref } from 'vue'

export interface PlayerChannel {
  id: number
  name: string
}

/** The channel in the floating player, rendered by <ChannelPlayer /> in the layout. It stays while pages change. */
export const playerChannel = ref<PlayerChannel | null>(null)

export const watchChannel = (c: PlayerChannel) => (playerChannel.value = c)

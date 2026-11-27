<script lang="ts">
  import { icon } from '../icons';

  let { name, size = '1.15em' }: { name: string; size?: string } = $props();
</script>

<span class="icon" style:font-size={size}>{@html icon(name)}</span>

<style>
  .icon {
    display: inline-flex;
    flex: none;
    line-height: 0;
    vertical-align: -0.2em;
  }
</style>

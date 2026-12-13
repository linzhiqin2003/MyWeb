<script setup>
defineProps({ reading: { type: Object, required: true } })
</script>

<template>
  <section class="at-prose">
    <small class="at-gold">{{ reading.source === 'ai' ? '塔罗师 LZQ · 烛下解牌' : '离线牌典参考' }}</small>
    <p class="at-muted">{{ reading.silent ? '默念一问' : reading.question }}</p>
    <p v-if="reading.sensitive && !reading.support && reading.folio">{{ reading.opening }}</p>
    <template v-if="reading.folio">
      <p v-if="reading.folio.overview" class="at-gold">{{ reading.folio.overview }}</p>
      <template v-if="reading.folio.pattern_insight">
        <h3>牌阵的底色</h3>
        <p>{{ reading.folio.pattern_insight }}</p>
      </template>
      <section v-for="(note, i) in reading.folio.card_notes" :key="i" class="at-card-note">
        <img
          v-if="reading.cards[i]?.img"
          loading="lazy"
          :src="'/cards/' + reading.cards[i].img"
          alt=""
          :class="{ inverted: reading.cards[i].reversed }"
        />
        <h3>
          {{ note.position_cn }} · {{ reading.cards[i]?.name_cn }}
          <small>{{ reading.cards[i]?.reversed ? '逆位' : '正位' }}</small>
        </h3>
        <p>{{ note.text }}</p>
      </section>
      <h3 v-if="reading.folio.connection_notes?.length">牌与牌之间</h3>
      <p v-for="(link, i) in reading.folio.connection_notes" :key="i">{{ link.text }}</p>
      <h3>可以试着这样做</h3>
      <p v-for="line in reading.folio.action_anchors" :key="line">{{ line }}</p>
      <p v-if="reading.folio.closing_note" class="at-gold">{{ reading.folio.closing_note }}</p>
    </template>
    <template v-else>
      <p>{{ reading.opening || reading.summary }}</p>
      <section v-for="(card, i) in reading.cards" :key="i">
        <h3>{{ card.position_cn }} · {{ card.name_cn }} {{ card.reversed ? '逆位' : '正位' }}</h3>
        <p v-if="reading.schema === 2">{{ reading.beats?.find((b) => b.cardIndex === i)?.text }}</p>
      </section>
      <p>{{ reading.synthesis || reading.interpretation }}</p>
      <p>{{ reading.advice }}</p>
    </template>
    <h3 v-if="reading.followups?.length">烛下续谈</h3>
    <section v-for="turn in reading.followups" :key="turn.turn_index" class="at-turn">
      <p class="at-gold">{{ turn.question }}</p>
      <small v-if="turn.source === 'server_fallback'" class="at-muted">离线牌典参考</small>
      <p>{{ turn.text }}</p>
    </section>
    <section v-if="reading.clarifier" class="at-card-note at-clarification">
      <img
        :src="'/cards/' + reading.clarifier.card.img"
        :class="{ inverted: reading.clarifier.card.reversed }"
        alt=""
      />
      <h3>补牌 · {{ reading.clarifier.card.name_cn }} {{ reading.clarifier.card.orientation }}</h3>
      <small v-if="reading.clarifier.source === 'server_fallback'" class="at-muted">离线牌典参考</small>
      <p>{{ reading.clarifier.text }}</p>
    </section>
  </section>
</template>

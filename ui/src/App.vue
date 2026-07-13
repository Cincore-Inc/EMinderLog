<template>
  <div id="app">
    <router-view />
    <modifyPsw />
  </div>
</template>

<script>
import modifyPsw from "@/components/ModifyPsw/index";
export default {
  name: "App",
  components: { modifyPsw },
  mounted() {
    console.log("App mounted");
  },
};
</script>
<style>
.el-dialog {
  border-radius: 6px
}
</style>

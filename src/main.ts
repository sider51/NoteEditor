import { mount } from 'svelte';
import App from './App.svelte';
const target = document.getElementById('app');
if (!target) throw new Error('アプリの起動先が見つかりません。');
mount(App, { target });
import './editor.css';

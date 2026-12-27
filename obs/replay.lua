-- Beans GD League: replays in the match scene
--
-- Install once: OBS > Tools > Scripts > + > choose this file. Keep the file where it is, OBS loads it from there.
-- When a player beats the level, the match scene asks OBS to save the replay buffer (the last seconds of the stream picture).
-- This script hands that clip over to the match scene, which cuts out the winner's window and plays it in slow motion.
-- No extra scene or source is needed.

local obs = obslua

local address = "bgdl-standings.pages.dev"   -- the match scene is the browser source with this text and "overlay" in its address
local target, started = nil, false           -- name of the match source; did this script start the buffer?

local function log(text) obs.script_log(obs.LOG_INFO, text) end

---------- the match scene ----------
-- finds its browser source and allows it to save the replay buffer ("Page permissions: Basic", the source reloads once)
local function find_match()
  target = nil
  local sources = obs.obs_enum_sources()
  if sources == nil then return end
  for _, source in ipairs(sources) do
    if obs.obs_source_get_unversioned_id(source) == "browser_source" then
      local settings = obs.obs_source_get_settings(source)
      local url = obs.obs_data_get_string(settings, "url")
      if string.find(url, address, 1, true) and string.find(url, "overlay", 1, true) and not string.find(url, "#control", 1, true) then
        target = obs.obs_source_get_name(source)
        if obs.obs_data_get_int(settings, "webpage_control_level") < 3 then
          obs.obs_data_set_int(settings, "webpage_control_level", 3)
          obs.obs_source_update(source, settings)
          log("match scene may now save replays: " .. target)
        end
      end
      obs.obs_data_release(settings)
    end
  end
  obs.source_list_release(sources)
end

local function tell(json)
  if target == nil then return end
  local source = obs.obs_get_source_by_name(target)
  if source == nil then target = nil; return end
  local cd = obs.calldata_create()
  obs.calldata_set_string(cd, "eventName", "bgdl-replay")
  obs.calldata_set_string(cd, "jsonString", json)
  obs.proc_handler_call(obs.obs_source_get_proc_handler(source), "javascript_event", cd)
  obs.calldata_destroy(cd)
  obs.obs_source_release(source)
end

---------- handing over a clip ----------
local pair = {}                                -- 12 bits -> two characters of base64
do
  local a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  for i = 0, 4095 do local h, l = math.floor(i / 64), i % 64; pair[i] = a:sub(h + 1, h + 1) .. a:sub(l + 1, l + 1) end
end
local function base64(s)
  local out, n, byte, floor = {}, 0, string.byte, math.floor
  for i = 1, #s - #s % 3, 3 do
    local a, b, c = byte(s, i, i + 2)
    out[n + 1] = pair[a * 16 + floor(b / 16)]; out[n + 2] = pair[(b % 16) * 256 + c]; n = n + 2
  end
  if #s % 3 == 1 then out[n + 1] = pair[byte(s, #s) * 16] .. "=="
  elseif #s % 3 == 2 then local a, b = byte(s, #s - 1, #s); out[n + 1] = pair[a * 16 + floor(b / 16)]; out[n + 2] = pair[(b % 16) * 256]:sub(1, 1) .. "=" end
  return table.concat(out)
end

local file, part, slowest, since
local function send()                          -- small pieces, at most about 3 ms per picture, so the stream never stutters
  local from = os.clock()
  while file ~= nil and os.clock() - from < 0.002 do
    local data = file:read(24576)
    if data ~= nil then
      part = part + 1
      tell('{"part":' .. part .. ',"data":"' .. base64(data) .. '"}')
    else
      file:close(); file = nil
      tell('{"done":' .. part .. '}')
      log(string.format("replay handed over: %d parts in %.1f s, at most %.1f ms at a time", part, (obs.os_gettime_ns() - since) / 1e9, slowest * 1000))
    end
  end
  slowest = math.max(slowest, os.clock() - from)
  if file == nil then obs.timer_remove(send) end
end
local function hand_over(path)
  if file ~= nil then file:close(); obs.timer_remove(send) end
  file = path and io.open(path, "rb") or nil
  if file == nil then log("can't open " .. tostring(path)); return end
  part, slowest, since = 0, 0, obs.os_gettime_ns()
  tell('{"start":"' .. (path:match("%.(%w+)$") or "") .. '"}')
  obs.timer_add(send, 5)
end

---------- replay buffer ----------
local function enabled()
  local output = obs.obs_frontend_get_replay_buffer_output()
  if output == nil then return false end
  obs.obs_output_release(output)
  return true
end
local function live() return obs.obs_frontend_streaming_active() or obs.obs_frontend_recording_active() end

-- the same as the check box under Settings > Output > Replay Buffer; OBS reads it at the next start
local function enable()
  local config = obs.obs_frontend_get_profile_config()
  local section = obs.config_get_string(config, "Output", "Mode") == "Advanced" and "AdvOut" or "SimpleOutput"
  obs.config_set_bool(config, section, "RecRB", true)
  obs.config_set_int(config, section, "RecRBTime", 20)
  obs.config_save_safe(config, "tmp", nil)
  log("replay buffer switched on, please restart OBS once")
end

local function hello()                         -- the control panel shows whether replays are ready
  if file ~= nil then return end
  if target == nil then find_match() end
  tell('{"hello":true,"enabled":' .. tostring(enabled()) .. ',"running":' .. tostring(obs.obs_frontend_replay_buffer_active()) .. '}')
end

local function on_event(event)
  if event == obs.OBS_FRONTEND_EVENT_FINISHED_LOADING then
    find_match()
    if not enabled() then enable() end
  elseif event == obs.OBS_FRONTEND_EVENT_SCENE_COLLECTION_CHANGED then find_match()
  elseif event == obs.OBS_FRONTEND_EVENT_STREAMING_STARTED or event == obs.OBS_FRONTEND_EVENT_RECORDING_STARTED then
    if enabled() and not obs.obs_frontend_replay_buffer_active() then obs.obs_frontend_replay_buffer_start(); started = true end
  elseif event == obs.OBS_FRONTEND_EVENT_STREAMING_STOPPED or event == obs.OBS_FRONTEND_EVENT_RECORDING_STOPPED then
    if started and not live() then obs.obs_frontend_replay_buffer_stop(); started = false end
  elseif event == obs.OBS_FRONTEND_EVENT_REPLAY_BUFFER_SAVED then hand_over(obs.obs_frontend_get_last_replay())
  end
end

function script_description()
  return "<b>Beans GD League</b><br>Shows a slow-motion replay in the match scene when a player beats the level. The replay buffer starts and stops together with the stream."
end

function script_properties()
  local p = obs.obs_properties_create()
  obs.obs_properties_add_text(p, "address", "Address contains", obs.OBS_TEXT_DEFAULT)
  return p
end

function script_defaults(s) obs.obs_data_set_default_string(s, "address", address) end
function script_update(s) address = obs.obs_data_get_string(s, "address"); target = nil end
function script_load(s)
  obs.obs_frontend_add_event_callback(on_event)
  obs.timer_add(hello, 3000)
end
function script_unload() if file ~= nil then file:close() end end

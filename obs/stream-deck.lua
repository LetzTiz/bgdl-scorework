-- Beans GD League: buttons of the control panel on a Stream Deck (or any keyboard)
--
-- Install once: OBS > Tools > Scripts > + > choose this file. Keep the file where it is, OBS loads it from there.
-- The script adds hotkeys to OBS that work no matter which window is open. They are already set to F13 - F24, keys that no normal
-- keyboard has, so nothing else reacts to them. On the Stream Deck: action "Hotkey" with the same key. The list is in the script window.
-- Other keys can be chosen under OBS > Settings > Hotkeys ("BGDL: ...").

local obs = obslua

local address = "bgdl-standings.pages.dev"   -- the match scene is the browser source with this text and "overlay" in its address

-- what it is called in the match scene (KEYS in js/overlay.js), name, key
local KEYS = {
  { "reveal",    "Reveal level",             "F13" },
  { "timer",     "Start / Pause / Continue", "F14" },
  { "tech",      "Technical break",          "F15" },
  { "round",     "End round / Next round",   "F16" },
  { "standings", "Standings",                "F17" },
  { "matchday",  "Match day",                "F18" },
  { "level",     "Level",                    "F19" },
  { "versus",    "Teams",                    "F20" },
  { "hardest",   "Hardest",                  "F21" },
  { "top",       "Top 8",                    "F22" },
  { "board",     "Stats",                    "F23" },
  { "prices",    "Orbs",                     "F24" },
}

---------- the match scene ----------
-- if there are several, the one that is on screen; never more than one, otherwise a key would count twice
local function send(key)
  local sources = obs.obs_enum_sources()
  if sources == nil then return end
  local target = nil
  for _, source in ipairs(sources) do
    if obs.obs_source_get_unversioned_id(source) == "browser_source" then
      local settings = obs.obs_source_get_settings(source)
      local url = obs.obs_data_get_string(settings, "url")
      obs.obs_data_release(settings)
      if string.find(url, address, 1, true) and string.find(url, "overlay", 1, true) and not string.find(url, "#control", 1, true)
        and (target == nil or obs.obs_source_active(source)) then target = source end
    end
  end
  if target == nil then
    obs.script_log(obs.LOG_WARNING, "There is no match scene with \"" .. address .. "\" and \"overlay\" in its address.")
  else
    local cd = obs.calldata_create()
    obs.calldata_set_string(cd, "eventName", "bgdl-key")
    obs.calldata_set_string(cd, "jsonString", '{"key":"' .. key .. '"}')
    obs.proc_handler_call(obs.obs_source_get_proc_handler(target), "javascript_event", cd)
    obs.calldata_destroy(cd)
  end
  obs.source_list_release(sources)
end

---------- hotkeys ----------
local ids = {}

function script_load(settings)
  for _, k in ipairs(KEYS) do
    local key, name, default = k[1], k[2], k[3]
    local id = obs.obs_hotkey_register_frontend("bgdl_" .. key, "BGDL: " .. name, function(pressed) if pressed then send(key) end end)
    ids[key] = id
    -- the first time F13 - F24, after that whatever is set under Settings > Hotkeys (also none)
    if not obs.obs_data_has_user_value(settings, "key_" .. key) then
      local list, one = obs.obs_data_array_create(), obs.obs_data_create()
      obs.obs_data_set_string(one, "key", "OBS_KEY_" .. default)
      obs.obs_data_array_push_back(list, one)
      obs.obs_data_set_array(settings, "key_" .. key, list)
      obs.obs_data_release(one); obs.obs_data_array_release(list)
    end
    local saved = obs.obs_data_get_array(settings, "key_" .. key)
    obs.obs_hotkey_load(id, saved)
    obs.obs_data_array_release(saved)
  end
end

function script_save(settings)
  for key, id in pairs(ids) do
    local list = obs.obs_hotkey_save(id)
    obs.obs_data_set_array(settings, "key_" .. key, list)
    obs.obs_data_array_release(list)
  end
end

function script_description()
  local rows = {}
  for _, k in ipairs(KEYS) do rows[#rows + 1] = "<tr><td><b>" .. k[3] .. "</b>&nbsp;&nbsp;</td><td>" .. k[2] .. "</td></tr>" end
  return "<b>Beans GD League</b><br>Buttons of the control panel as hotkeys. Stream Deck: action \"Hotkey\" with these keys.<br><br><table>" .. table.concat(rows) .. "</table>"
end

function script_properties()
  local p = obs.obs_properties_create()
  obs.obs_properties_add_text(p, "address", "Address contains", obs.OBS_TEXT_DEFAULT)
  return p
end
function script_defaults(s) obs.obs_data_set_default_string(s, "address", address) end
function script_update(s) address = obs.obs_data_get_string(s, "address") end

/**
 * 配置文件 ———— 用于配置和文件读写
 * 
 */
import path from 'path'
import fs from 'fs'
import YAML from 'yaml'
import { fileURLToPath } from 'url'

// 插件实际位置是 <yunzai>/plugins/yoyo-plugin。不能用 process.cwd() 再拼一层 plugins：
// 在插件目录里跑测试或脚本时 cwd 就是插件自身，会把目录建到 yoyo-plugin/plugins/ 下面。
const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

class Setting {
  constructor() {
    this.path = pluginRoot.replace(/\\/g, '/')
    this.yunzaiPath = path.resolve(pluginRoot, '../..').replace(/\\/g, '/')

    fs.mkdirSync(path.join(this.path, 'resources/UI'), { recursive: true })

    // 初始化config
    this.config = this.initConfig()
    // 匹配前缀
    this.rulePrefix = '(?:(?:' + this.config.rulePrefix.join('|') + ') *)'

  }
  // 配置文件
  initConfig() {
    return this.reloadConfig()
  }

  /** 从磁盘重载 config，避免内存与 config.yaml 不一致 */
  reloadConfig() {
    if (!fs.existsSync(path.join(this.path, 'config/config.yaml'))) {
      fs.copyFileSync(path.join(this.path, 'config/default.yaml'), path.join(this.path, 'config/config.yaml'))
    }
    const defConfig = this.getData('config/default') || {}
    const config = this.getData('config/config') || {}

    Object.keys(defConfig).forEach(key => {
      if (!(key in config)) {
        config[key] = defConfig[key]
      }
    })
    this.setData('config/config', config)
    this.config = config
    this.rulePrefix = '(?:(?:' + this.config.rulePrefix.join('|') + ') *)'
    return config
  }
  /**
   * 获取YAML数据
   * @param {*} filePath yaml文件地址
   */
  getData(filePath, defValue, root = 'yoyo') {
    root = root == 'yoyo' ? this.path : root == 'yunzai' ? (this.yunzaiPath + '/data/yoyo-plugin') : root
    filePath = path.join(root, filePath)
    if (!filePath.includes('.yaml')) {
      filePath += '.yaml'
    }
    let dirPath = path.dirname(filePath)
    let filename = path.basename(filePath)
    try {
      if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true })
      if (!fs.existsSync(filePath)) return defValue
      return YAML.parse(fs.readFileSync(filePath, 'utf8'))
    } catch (error) {
      logger.error(`[${filename}] 读取失败 ${error}`)
      return defValue
    }
  }
  // 写入对应模块数据文件
  setData(filePath, data, root = 'yoyo') {
    root = root == 'yoyo' ? this.path : root == 'yunzai' ? (this.yunzaiPath + '/data/yoyo-plugin') : root
    filePath = path.join(root, filePath)
    if (!filePath.includes('.yaml')) {
      filePath += '.yaml'
    }
    let dirPath = path.dirname(filePath)
    let filename = path.basename(filePath)
    try {
      if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true })
      fs.writeFileSync(filePath, YAML.stringify(data, { aliasDuplicateObjects: false }), 'utf8')
    } catch (error) {
      logger.error(`[${filename}] 写入失败 ${error}`)
      return false
    }
    return true
  }
}

export default new Setting()

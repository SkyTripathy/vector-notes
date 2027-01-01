using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace VectorNotesInstaller
{
    public class InstallerForm : Form
    {
        private Panel welcomePanel;
        private Panel progressPanel;
        private Panel finishPanel;

        private CheckBox desktopShortcutCheck;
        private CheckBox launchAfterCheck;

        private ProgressBar progressBar;
        private Label progressTitleLabel;
        private Label progressStatusLabel;
        private Label progressPercentLabel;

        private string sourceDir;
        private string installDir;
        private bool silentMode;

        public InstallerForm(bool isSilent)
        {
            this.silentMode = isSilent;

            this.Text = "Vector Notes v2.3.1 Setup";
            this.ClientSize = new Size(560, 380);
            this.FormBorderStyle = FormBorderStyle.FixedDialog;
            this.MaximizeBox = false;
            this.MinimizeBox = true;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = Color.FromArgb(250, 249, 246);
            this.Font = new Font("Segoe UI", 9.5f);

            try
            {
                this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch {}

            string exeDir = AppDomain.CurrentDomain.BaseDirectory;
            sourceDir = Path.Combine(exeDir, "Vector-Notes-win-x64");
            if (!Directory.Exists(sourceDir))
            {
                sourceDir = Path.Combine(exeDir, "..", "release", "Vector-Notes-win-x64");
            }
            if (!Directory.Exists(sourceDir))
            {
                sourceDir = Path.Combine(exeDir, "release", "Vector-Notes-win-x64");
            }

            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            installDir = Path.Combine(localAppData, "Programs", "Vector Notes");

            BuildHeaderBanner();
            BuildWelcomePanel();
            BuildProgressPanel();
            BuildFinishPanel();

            if (this.silentMode)
            {
                ShowPanel(progressPanel);
                this.Load += delegate { StartInstallWorker(); };
            }
            else
            {
                ShowPanel(welcomePanel);
            }
        }

        private void BuildHeaderBanner()
        {
            Panel banner = new Panel();
            banner.Dock = DockStyle.Top;
            banner.Height = 82;
            banner.BackColor = Color.FromArgb(242, 240, 234);

            PictureBox iconBox = new PictureBox();
            iconBox.Location = new Point(28, 17);
            iconBox.Size = new Size(48, 48);
            iconBox.SizeMode = PictureBoxSizeMode.StretchImage;
            try
            {
                if (this.Icon != null)
                {
                    iconBox.Image = this.Icon.ToBitmap();
                }
            }
            catch {}
            banner.Controls.Add(iconBox);

            Label headerTitle = new Label();
            headerTitle.Text = "Vector Notes";
            headerTitle.Font = new Font("Segoe UI", 16f, FontStyle.Bold);
            headerTitle.ForeColor = Color.FromArgb(34, 34, 32);
            headerTitle.Location = new Point(90, 16);
            headerTitle.Size = new Size(340, 28);
            banner.Controls.Add(headerTitle);

            Label headerSub = new Label();
            headerSub.Text = "Version 2.3.1  •  Calm Local-First Apple Notes for Windows";
            headerSub.Font = new Font("Segoe UI", 9.5f);
            headerSub.ForeColor = Color.FromArgb(115, 112, 104);
            headerSub.Location = new Point(91, 46);
            headerSub.Size = new Size(430, 20);
            banner.Controls.Add(headerSub);

            Panel sep = new Panel();
            sep.Dock = DockStyle.Bottom;
            sep.Height = 1;
            sep.BackColor = Color.FromArgb(224, 221, 213);
            banner.Controls.Add(sep);

            this.Controls.Add(banner);
        }

        private void BuildWelcomePanel()
        {
            welcomePanel = new Panel();
            welcomePanel.Location = new Point(0, 82);
            welcomePanel.Size = new Size(560, 298);
            welcomePanel.BackColor = Color.FromArgb(250, 249, 246);

            Label introTitle = new Label();
            introTitle.Text = "Welcome to Vector Notes Setup";
            introTitle.Font = new Font("Segoe UI", 12.5f, FontStyle.Bold);
            introTitle.ForeColor = Color.FromArgb(34, 34, 32);
            introTitle.Location = new Point(30, 22);
            introTitle.Size = new Size(480, 26);
            welcomePanel.Controls.Add(introTitle);

            Label introDesc = new Label();
            introDesc.Text = "Setup will install Vector Notes v2.3.1 cleanly on your PC with automatic local backups, instant Light & Dark modes, and optional Cloud Sync.\n\nAll existing notes in %APPDATA%\\Vector Notes (and legacy Doff Notes installs) are preserved automatically.";
            introDesc.Font = new Font("Segoe UI", 9.5f);
            introDesc.ForeColor = Color.FromArgb(92, 90, 84);
            introDesc.Location = new Point(30, 54);
            introDesc.Size = new Size(495, 68);
            welcomePanel.Controls.Add(introDesc);

            Label destLabel = new Label();
            destLabel.Text = "Install Location:  " + installDir;
            destLabel.Font = new Font("Segoe UI", 8.8f);
            destLabel.ForeColor = Color.FromArgb(128, 125, 118);
            destLabel.Location = new Point(30, 128);
            destLabel.Size = new Size(495, 22);
            welcomePanel.Controls.Add(destLabel);

            desktopShortcutCheck = new CheckBox();
            desktopShortcutCheck.Text = "Create a Desktop shortcut";
            desktopShortcutCheck.Checked = true;
            desktopShortcutCheck.ForeColor = Color.FromArgb(42, 42, 40);
            desktopShortcutCheck.Location = new Point(32, 164);
            desktopShortcutCheck.Size = new Size(340, 24);
            welcomePanel.Controls.Add(desktopShortcutCheck);

            launchAfterCheck = new CheckBox();
            launchAfterCheck.Text = "Launch Vector Notes when installation completes";
            launchAfterCheck.Checked = true;
            launchAfterCheck.ForeColor = Color.FromArgb(42, 42, 40);
            launchAfterCheck.Location = new Point(32, 192);
            launchAfterCheck.Size = new Size(380, 24);
            welcomePanel.Controls.Add(launchAfterCheck);

            Panel footerSep = new Panel();
            footerSep.Location = new Point(0, 236);
            footerSep.Size = new Size(560, 1);
            footerSep.BackColor = Color.FromArgb(228, 225, 217);
            welcomePanel.Controls.Add(footerSep);

            Button cancelBtn = new Button();
            cancelBtn.Text = "Cancel";
            cancelBtn.Location = new Point(316, 250);
            cancelBtn.Size = new Size(96, 34);
            cancelBtn.FlatStyle = FlatStyle.Flat;
            cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(205, 202, 195);
            cancelBtn.BackColor = Color.White;
            cancelBtn.ForeColor = Color.FromArgb(60, 60, 58);
            cancelBtn.Click += delegate { this.Close(); };
            welcomePanel.Controls.Add(cancelBtn);

            Button installBtn = new Button();
            installBtn.Text = "Install Now";
            installBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            installBtn.Location = new Point(422, 250);
            installBtn.Size = new Size(112, 34);
            installBtn.FlatStyle = FlatStyle.Flat;
            installBtn.FlatAppearance.BorderSize = 0;
            installBtn.BackColor = Color.FromArgb(184, 125, 24);
            installBtn.ForeColor = Color.White;
            installBtn.Click += delegate
            {
                ShowPanel(progressPanel);
                StartInstallWorker();
            };
            welcomePanel.Controls.Add(installBtn);

            this.Controls.Add(welcomePanel);
        }

        private void BuildProgressPanel()
        {
            progressPanel = new Panel();
            progressPanel.Location = new Point(0, 82);
            progressPanel.Size = new Size(560, 298);
            progressPanel.BackColor = Color.FromArgb(250, 249, 246);

            progressTitleLabel = new Label();
            progressTitleLabel.Text = "Installing Vector Notes...";
            progressTitleLabel.Font = new Font("Segoe UI", 12.5f, FontStyle.Bold);
            progressTitleLabel.ForeColor = Color.FromArgb(34, 34, 32);
            progressTitleLabel.Location = new Point(32, 42);
            progressTitleLabel.Size = new Size(460, 28);
            progressPanel.Controls.Add(progressTitleLabel);

            progressStatusLabel = new Label();
            progressStatusLabel.Text = "Preparing setup files...";
            progressStatusLabel.Font = new Font("Segoe UI", 9.5f);
            progressStatusLabel.ForeColor = Color.FromArgb(110, 108, 102);
            progressStatusLabel.Location = new Point(32, 82);
            progressStatusLabel.Size = new Size(400, 22);
            progressPanel.Controls.Add(progressStatusLabel);

            progressPercentLabel = new Label();
            progressPercentLabel.Text = "0%";
            progressPercentLabel.TextAlign = ContentAlignment.MiddleRight;
            progressPercentLabel.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            progressPercentLabel.ForeColor = Color.FromArgb(184, 125, 24);
            progressPercentLabel.Location = new Point(450, 82);
            progressPercentLabel.Size = new Size(76, 22);
            progressPanel.Controls.Add(progressPercentLabel);

            progressBar = new ProgressBar();
            progressBar.Location = new Point(32, 114);
            progressBar.Size = new Size(494, 22);
            progressBar.Style = ProgressBarStyle.Continuous;
            progressPanel.Controls.Add(progressBar);

            Label tipLabel = new Label();
            tipLabel.Text = "Please wait while Vector Notes configures shortcuts and verifies files.";
            tipLabel.Font = new Font("Segoe UI", 8.8f);
            tipLabel.ForeColor = Color.FromArgb(145, 142, 136);
            tipLabel.Location = new Point(32, 152);
            tipLabel.Size = new Size(490, 22);
            progressPanel.Controls.Add(tipLabel);

            this.Controls.Add(progressPanel);
        }

        private void BuildFinishPanel()
        {
            finishPanel = new Panel();
            finishPanel.Location = new Point(0, 82);
            finishPanel.Size = new Size(560, 298);
            finishPanel.BackColor = Color.FromArgb(250, 249, 246);

            Label doneBadge = new Label();
            doneBadge.Text = "Installation Complete";
            doneBadge.Font = new Font("Segoe UI", 13.5f, FontStyle.Bold);
            doneBadge.ForeColor = Color.FromArgb(22, 128, 72);
            doneBadge.Location = new Point(32, 34);
            doneBadge.Size = new Size(480, 30);
            finishPanel.Controls.Add(doneBadge);

            Label doneDesc = new Label();
            doneDesc.Text = "Vector Notes v2.3.1 has been installed successfully on your computer.\n\nShortcuts have been added to your Start Menu and you can uninstall anytime from Windows Installed Apps settings.";
            doneDesc.Font = new Font("Segoe UI", 9.5f);
            doneDesc.ForeColor = Color.FromArgb(92, 90, 84);
            doneDesc.Location = new Point(32, 76);
            doneDesc.Size = new Size(490, 74);
            finishPanel.Controls.Add(doneDesc);

            Panel footerSep = new Panel();
            footerSep.Location = new Point(0, 236);
            footerSep.Size = new Size(560, 1);
            footerSep.BackColor = Color.FromArgb(228, 225, 217);
            finishPanel.Controls.Add(footerSep);

            Button finishBtn = new Button();
            finishBtn.Text = "Finish & Open Vector Notes";
            finishBtn.Font = new Font("Segoe UI", 9.5f, FontStyle.Bold);
            finishBtn.Location = new Point(344, 250);
            finishBtn.Size = new Size(190, 34);
            finishBtn.FlatStyle = FlatStyle.Flat;
            finishBtn.FlatAppearance.BorderSize = 0;
            finishBtn.BackColor = Color.FromArgb(184, 125, 24);
            finishBtn.ForeColor = Color.White;
            finishBtn.Click += delegate
            {
                LaunchInstalledApp();
                this.Close();
            };
            finishPanel.Controls.Add(finishBtn);

            this.Controls.Add(finishPanel);
        }

        private void ShowPanel(Panel target)
        {
            welcomePanel.Visible = (target == welcomePanel);
            progressPanel.Visible = (target == progressPanel);
            finishPanel.Visible = (target == finishPanel);
        }

        private void UpdateProgress(string status, int percent)
        {
            if (this.InvokeRequired)
            {
                this.Invoke((MethodInvoker)delegate
                {
                    progressStatusLabel.Text = status;
                    progressBar.Value = Math.Max(0, Math.Min(100, percent));
                    progressPercentLabel.Text = percent.ToString() + "%";
                });
            }
            else
            {
                progressStatusLabel.Text = status;
                progressBar.Value = Math.Max(0, Math.Min(100, percent));
                progressPercentLabel.Text = percent.ToString() + "%";
            }
        }

        private void StartInstallWorker()
        {
            bool createDesktop = desktopShortcutCheck.Checked;
            bool shouldLaunchAfter = this.silentMode || launchAfterCheck.Checked;

            Thread worker = new Thread(delegate()
            {
                try
                {
                    UpdateProgress("Closing any active instances of Vector Notes...", 15);
                    if (this.silentMode)
                    {
                        Thread.Sleep(700);
                    }
                    ForceStopProcessTree("Vector Notes");
                    ForceStopProcessTree("Doff Notes");
                    Thread.Sleep(600);

                    UpdateProgress("Extracting application files...", 45);
                    Assembly asm = Assembly.GetExecutingAssembly();
                    Stream embeddedZip = asm.GetManifestResourceStream("app.zip");

                    if (embeddedZip != null)
                    {
                        using (embeddedZip)
                        {
                            ExtractEmbeddedZip(embeddedZip, installDir);
                        }
                    }
                    else if (Directory.Exists(sourceDir))
                    {
                        CopyDirectory(sourceDir, installDir);
                    }
                    else
                    {
                        this.Invoke((MethodInvoker)delegate
                        {
                            MessageBox.Show("Installation package missing. Please re-download Vector-Notes-Setup.exe.", "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                            this.Close();
                        });
                        return;
                    }

                    UpdateProgress("Creating shortcuts and Windows uninstall entry...", 80);
                    string targetExe = Path.Combine(installDir, "Vector Notes.exe");
                    string iconPath = Path.Combine(installDir, "resources", "app", "resources", "icon.ico");
                    if (!File.Exists(iconPath))
                    {
                        iconPath = Path.Combine(installDir, "resources", "icon.ico");
                    }
                    if (!File.Exists(iconPath))
                    {
                        iconPath = targetExe;
                    }

                    if (createDesktop)
                    {
                        string desktopDir = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
                        string desktopLnk = Path.Combine(desktopDir, "Vector Notes.lnk");
                        CreateShortcut(desktopLnk, targetExe, iconPath, "Vector Notes - Apple Notes for Windows");
                        try
                        {
                            string oldDesktopLnk = Path.Combine(desktopDir, "Doff Notes.lnk");
                            if (File.Exists(oldDesktopLnk)) File.Delete(oldDesktopLnk);
                        }
                        catch {}
                    }

                    string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                    string startMenuDir = Path.Combine(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Vector Notes");
                    Directory.CreateDirectory(startMenuDir);
                    string startMenuLnk = Path.Combine(startMenuDir, "Vector Notes.lnk");
                    CreateShortcut(startMenuLnk, targetExe, iconPath, "Vector Notes - Apple Notes for Windows");

                    try
                    {
                        string oldStartMenuDir = Path.Combine(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Doff Notes");
                        if (Directory.Exists(oldStartMenuDir)) Directory.Delete(oldStartMenuDir, true);
                        Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\DoffNotes", false);
                    }
                    catch {}

                    try
                    {
                        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\VectorNotes"))
                        {
                            if (key != null)
                            {
                                key.SetValue("DisplayName", "Vector Notes");
                                key.SetValue("DisplayVersion", "2.3.1");
                                key.SetValue("Publisher", "SkyTripathy / Vector Notes");
                                key.SetValue("DisplayIcon", targetExe + ",0");
                                key.SetValue("InstallLocation", installDir);
                                key.SetValue("UninstallString", "\"" + Path.Combine(installDir, "Uninstall.cmd") + "\"");
                            }
                        }
                    }
                    catch {}

                    string uninstallerCmd = Path.Combine(installDir, "Uninstall.cmd");
                    string cmdContent = "@echo off\r\n" +
                        "taskkill /F /IM \"Vector Notes.exe\" >nul 2>&1\r\n" +
                        "del /Q \"%USERPROFILE%\\Desktop\\Vector Notes.lnk\" >nul 2>&1\r\n" +
                        "rmdir /S /Q \"%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Vector Notes\" >nul 2>&1\r\n" +
                        "reg delete \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\VectorNotes\" /f >nul 2>&1\r\n" +
                        "timeout /t 1 >nul\r\n" +
                        "rmdir /S /Q \"" + installDir + "\" >nul 2>&1\r\n" +
                        "exit\r\n";
                    File.WriteAllText(uninstallerCmd, cmdContent);

                    UpdateProgress("Installation finished!", 100);
                    Thread.Sleep(250);

                    this.Invoke((MethodInvoker)delegate
                    {
                        if (this.silentMode)
                        {
                            LaunchInstalledApp();
                            this.Close();
                        }
                        else if (shouldLaunchAfter)
                        {
                            LaunchInstalledApp();
                            ShowPanel(finishPanel);
                        }
                        else
                        {
                            ShowPanel(finishPanel);
                        }
                    });
                }
                catch (Exception ex)
                {
                    this.Invoke((MethodInvoker)delegate
                    {
                        MessageBox.Show("Error during installation: " + ex.Message, "Setup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
                        this.Close();
                    });
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }

        private void LaunchInstalledApp()
        {
            string targetExe = Path.Combine(installDir, "Vector Notes.exe");
            if (File.Exists(targetExe))
            {
                try { Process.Start(targetExe); } catch {}
            }
        }

        private void ForceStopProcessTree(string processName)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = "taskkill.exe";
                psi.Arguments = "/F /T /IM \"" + processName + ".exe\"";
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process tk = Process.Start(psi);
                if (tk != null) tk.WaitForExit(4000);
            }
            catch {}

            try
            {
                foreach (Process proc in Process.GetProcessesByName(processName))
                {
                    try { proc.Kill(); proc.WaitForExit(2000); } catch {}
                }
            }
            catch {}

            int waited = 0;
            while (waited < 6000)
            {
                Process[] remaining = Process.GetProcessesByName(processName);
                if (remaining == null || remaining.Length == 0) break;
                Thread.Sleep(250);
                waited += 250;
            }
        }

        private void ExtractEmbeddedZip(Stream zipStream, string destination)
        {
            Directory.CreateDirectory(destination);
            using (ZipArchive archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string targetPath = Path.Combine(destination, entry.FullName);
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(targetPath);
                    }
                    else
                    {
                        string dir = Path.GetDirectoryName(targetPath);
                        if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir))
                        {
                            Directory.CreateDirectory(dir);
                        }
                        int attempt = 0;
                        while (true)
                        {
                            try
                            {
                                entry.ExtractToFile(targetPath, true);
                                break;
                            }
                            catch (IOException)
                            {
                                attempt++;
                                if (attempt >= 6) throw;
                                Thread.Sleep(400);
                            }
                        }
                    }
                }
            }
        }

        private void CopyDirectory(string source, string destination)
        {
            Directory.CreateDirectory(destination);
            foreach (string file in Directory.GetFiles(source))
            {
                string destFile = Path.Combine(destination, Path.GetFileName(file));
                File.Copy(file, destFile, true);
            }
            foreach (string subDir in Directory.GetDirectories(source))
            {
                string destSubDir = Path.Combine(destination, Path.GetFileName(subDir));
                CopyDirectory(subDir, destSubDir);
            }
        }

        private void CreateShortcut(string shortcutPath, string targetPath, string iconPath, string description)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic shortcut = shell.CreateShortcut(shortcutPath);
            shortcut.TargetPath = targetPath;
            shortcut.WorkingDirectory = Path.GetDirectoryName(targetPath);
            shortcut.Description = description;
            if (File.Exists(iconPath))
            {
                shortcut.IconLocation = iconPath;
            }
            shortcut.Save();
        }

        [STAThread]
        public static void Main(string[] args)
        {
            bool isSilent = false;
            if (args != null)
            {
                foreach (string a in args)
                {
                    if (a != null && (a.Equals("/silent", StringComparison.OrdinalIgnoreCase) || a.Equals("--silent", StringComparison.OrdinalIgnoreCase)))
                    {
                        isSilent = true;
                        break;
                    }
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm(isSilent));
        }
    }
}
